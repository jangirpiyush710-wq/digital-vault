-- ============================================================================
-- ZeroLogin (zerologin.in) — PostgreSQL Schema, Limits & 24h Auto-Purge
-- ============================================================================
-- Run this entire script in your SQL Editor (safe for both fresh installs
-- and upgrading existing deployments).
-- Note: Enable "pg_cron" in Database -> Extensions for scheduled 24h purging.
-- ============================================================================

-- 1. Required Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Rooms Table
CREATE TABLE IF NOT EXISTS public.rooms (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL CHECK (char_length(name) BETWEEN 3 AND 30 AND name ~ '^[a-zA-Z0-9-]+$'),
  has_password      BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash     TEXT,
  password_salt     TEXT,
  duration_minutes  INTEGER NOT NULL CHECK (duration_minutes IN (10, 30, 60, 120, 300)),
  read_only         BOOLEAN NOT NULL DEFAULT FALSE,
  owner_token_hash  TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'deleted')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ NOT NULL,
  deleted_at        TIMESTAMPTZ,
  purge_after       TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '25 hours')
);

-- Upgrade existing rooms table duration constraint if migrating from older schema
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'rooms'
      AND constraint_name = 'rooms_duration_minutes_check'
  ) THEN
    ALTER TABLE public.rooms DROP CONSTRAINT rooms_duration_minutes_check;
  END IF;

  ALTER TABLE public.rooms
    ADD CONSTRAINT rooms_duration_minutes_check
    CHECK (duration_minutes IN (10, 30, 60, 120, 300));
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_active_name_unique ON public.rooms (name) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_rooms_name ON public.rooms (name);
CREATE INDEX IF NOT EXISTS idx_rooms_status_expires ON public.rooms (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_rooms_purge_after ON public.rooms (purge_after);

-- 3. Room Items Table (Uploaded Files + Text Notes)
-- Enforces 20 MB (20,971,520 bytes) per file and max 5 items / 100 MB per room.
-- Automatically deleted via ON DELETE CASCADE when the parent room is purged.
CREATE TABLE IF NOT EXISTS public.room_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id       UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  room_name     TEXT NOT NULL,
  item_type     TEXT NOT NULL DEFAULT 'file' CHECK (item_type IN ('file', 'text')),
  name          TEXT NOT NULL,
  display_title TEXT,
  mime_type     TEXT,
  size_bytes    BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0 AND size_bytes <= 20971520),
  text_content  TEXT,
  storage_path  TEXT,
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing room_items size_bytes constraint to 20 MB if migrating
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'room_items'
      AND constraint_name = 'room_items_size_bytes_check'
  ) THEN
    ALTER TABLE public.room_items DROP CONSTRAINT room_items_size_bytes_check;
  END IF;

  ALTER TABLE public.room_items
    ADD CONSTRAINT room_items_size_bytes_check
    CHECK (size_bytes >= 0 AND size_bytes <= 20971520);
END;
$$;

CREATE INDEX IF NOT EXISTS idx_room_items_room_id ON public.room_items (room_id);
CREATE INDEX IF NOT EXISTS idx_room_items_room_name ON public.room_items (room_name);

-- 3b. Trigger: Enforce max 5 items and 100 MB total storage per room
CREATE OR REPLACE FUNCTION public.fn_enforce_room_item_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_item_count INTEGER;
  v_total_bytes BIGINT;
BEGIN
  SELECT COUNT(*), COALESCE(SUM(size_bytes), 0)
  INTO v_item_count, v_total_bytes
  FROM public.room_items
  WHERE room_id = NEW.room_id;

  IF v_item_count >= 5 THEN
    RAISE EXCEPTION 'Maximum 5 items allowed per room.';
  END IF;

  IF (v_total_bytes + COALESCE(NEW.size_bytes, 0)) > 104857600 THEN
    RAISE EXCEPTION 'Room storage limit of 100 MB exceeded.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_room_items_enforce_limits ON public.room_items;
CREATE TRIGGER trg_room_items_enforce_limits
  BEFORE INSERT ON public.room_items
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_enforce_room_item_limits();

-- 4. Trigger: Automatically set 24-hour purge_after timestamp
-- Whenever a room is created, expired, or deleted, purge_after is set to 24 hours
-- after expiration/deletion so the database record & storage objects auto-delete in 24h.
CREATE OR REPLACE FUNCTION public.fn_set_room_purge_after()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.purge_after := NEW.expires_at + INTERVAL '24 hours';
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IN ('expired', 'deleted') AND OLD.status = 'active' THEN
      NEW.deleted_at := COALESCE(NEW.deleted_at, NOW());
      IF NEW.status = 'deleted' THEN
        NEW.purge_after := NOW() + INTERVAL '24 hours';
      ELSE
        NEW.purge_after := NEW.expires_at + INTERVAL '24 hours';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rooms_set_purge_after ON public.rooms;
CREATE TRIGGER trg_rooms_set_purge_after
  BEFORE INSERT OR UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_set_room_purge_after();

-- 5. Function: Mark expired rooms (when room time runs out)
CREATE OR REPLACE FUNCTION public.mark_expired_rooms()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  affected_count INTEGER;
BEGIN
  UPDATE public.rooms
  SET
    status = 'expired',
    deleted_at = COALESCE(deleted_at, expires_at),
    purge_after = expires_at + INTERVAL '24 hours'
  WHERE status = 'active'
    AND NOW() >= expires_at;

  GET DIAGNOSTICS affected_count = ROW_COUNT;
  RETURN affected_count;
END;
$$;

-- 6. Function: Permanently purge rooms & storage objects 24 hours after expiry/delete
CREATE OR REPLACE FUNCTION public.purge_rooms_after_24h()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  purged_count INTEGER;
BEGIN
  -- Remove file objects from Storage bucket 'zerologin-files'
  DELETE FROM storage.objects
  WHERE bucket_id = 'zerologin-files'
    AND name IN (
      SELECT ri.storage_path
      FROM public.room_items ri
      INNER JOIN public.rooms r ON r.id = ri.room_id
      WHERE ri.storage_path IS NOT NULL
        AND NOW() >= r.purge_after
    );

  -- Delete expired/deleted rooms past their 24h grace window (cascades to room_items)
  DELETE FROM public.rooms
  WHERE NOW() >= purge_after;

  GET DIAGNOSTICS purged_count = ROW_COUNT;
  RETURN purged_count;
END;
$$;

-- 7. RPC: Add a password to an existing room (only if not already set, owner-only)
CREATE OR REPLACE FUNCTION public.set_room_password(
  p_room_name TEXT,
  p_owner_token_hash TEXT,
  p_password_hash TEXT,
  p_password_salt TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.rooms
  SET
    has_password = TRUE,
    password_hash = p_password_hash,
    password_salt = p_password_salt
  WHERE name = p_room_name
    AND status = 'active'
    AND NOW() < expires_at
    AND owner_token_hash = p_owner_token_hash
    AND has_password = FALSE;

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows > 0;
END;
$$;

-- 8. RPC: Owner-only room deletion (enforces password check if password is set)
-- Marks room as 'deleted' immediately and schedules permanent DB purge in 24 hours.
CREATE OR REPLACE FUNCTION public.delete_room_by_owner(
  p_room_name TEXT,
  p_owner_token_hash TEXT,
  p_password_hash TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
BEGIN
  SELECT * INTO v_room
  FROM public.rooms
  WHERE name = p_room_name
    AND status = 'active';

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  -- Only the room owner can delete
  IF v_room.owner_token_hash <> p_owner_token_hash THEN
    RETURN FALSE;
  END IF;

  -- If room has a password, require matching password hash
  IF v_room.has_password AND (p_password_hash IS NULL OR v_room.password_hash <> p_password_hash) THEN
    RETURN FALSE;
  END IF;

  UPDATE public.rooms
  SET
    status = 'deleted',
    deleted_at = NOW(),
    purge_after = NOW() + INTERVAL '24 hours'
  WHERE id = v_room.id;

  RETURN TRUE;
END;
$$;

-- 8b. RPC: Owner-only item deletion
CREATE OR REPLACE FUNCTION public.delete_room_item_by_owner(
  p_item_id UUID,
  p_room_name TEXT,
  p_owner_token_hash TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_storage_path TEXT;
BEGIN
  SELECT ri.storage_path INTO v_storage_path
  FROM public.room_items ri
  INNER JOIN public.rooms r ON r.id = ri.room_id
  WHERE ri.id = p_item_id
    AND r.name = p_room_name
    AND r.owner_token_hash = p_owner_token_hash
    AND r.status = 'active';

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  DELETE FROM public.room_items WHERE id = p_item_id;
  RETURN COALESCE(v_storage_path, '');
END;
$$;

-- 9. Row Level Security (RLS)
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active rooms" ON public.rooms;
CREATE POLICY "Public read active rooms"
  ON public.rooms FOR SELECT
  USING (status = 'active' AND NOW() < expires_at);

DROP POLICY IF EXISTS "Public create rooms" ON public.rooms;
CREATE POLICY "Public create rooms"
  ON public.rooms FOR INSERT
  WITH CHECK (
    status = 'active'
    AND expires_at > NOW()
    AND duration_minutes IN (10, 30, 60, 120, 300)
  );

DROP POLICY IF EXISTS "Public read items of active rooms" ON public.room_items;
CREATE POLICY "Public read items of active rooms"
  ON public.room_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_items.room_id
        AND r.status = 'active'
        AND NOW() < r.expires_at
    )
  );

DROP POLICY IF EXISTS "Public insert items into writable rooms" ON public.room_items;
CREATE POLICY "Public insert items into writable rooms"
  ON public.room_items FOR INSERT
  WITH CHECK (
    size_bytes >= 0
    AND size_bytes <= 20971520
    AND EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_items.room_id
        AND r.status = 'active'
        AND NOW() < r.expires_at
        AND r.read_only = FALSE
    )
  );

-- 10. Storage Bucket ('zerologin-files') with 20 MB per-file size limit
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('zerologin-files', 'zerologin-files', FALSE, 20971520)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit;

DROP POLICY IF EXISTS "Allow upload to zerologin-files" ON storage.objects;
CREATE POLICY "Allow upload to zerologin-files"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'zerologin-files');

DROP POLICY IF EXISTS "Allow read from zerologin-files" ON storage.objects;
CREATE POLICY "Allow read from zerologin-files"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'zerologin-files');

DROP POLICY IF EXISTS "Allow delete from zerologin-files" ON storage.objects;
CREATE POLICY "Allow delete from zerologin-files"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'zerologin-files');

-- 10b. Explicit Grants for anon & authenticated roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT ON public.rooms TO anon, authenticated;
GRANT SELECT, INSERT ON public.room_items TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_expired_rooms() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_room_password(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_room_by_owner(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_room_item_by_owner(UUID, TEXT, TEXT) TO anon, authenticated;

-- 11. Automatic 24-Hour Cleanup Cron Job (requires pg_cron extension enabled)
-- Runs every 5 minutes to mark short-lived expired rooms (10m–5h) and purge rooms 24h after expiry/deletion.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE 'SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = ''zerologin-auto-purge-24h''';
    EXECUTE $dyn$
      SELECT cron.schedule(
        'zerologin-auto-purge-24h',
        '*/5 * * * *',
        $cron$
          SELECT public.mark_expired_rooms();
          SELECT public.purge_rooms_after_24h();
        $cron$
      )
    $dyn$;
  END IF;
END;
$$;
