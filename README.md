# ZeroLogin (`zerologin.in`)

**Share anything. Anywhere. No login required.**

## Features
- **ZeroLogin Branding & Domain (`zerologin.in`)**: Clean, modern UI with dark/light mode, invisible scrollbars, scroll-reveal animations, and floating interactive hero graphics.
- **Mobile-Friendly Navigation**: Responsive header and slide-down mobile menu across all pages (`index.html`, `create.html`, `room.html`, `expired.html`).
- **Room Password & Owner-Only Delete**:
  - Set an optional password at room creation, or **add a password later** inside the room if not set.
  - **Owner-Only Deletion**: Only the room owner can delete a room. If a password is set, password verification is required before deletion.
- **Supabase + 24-Hour Auto-Purge (`supabase/schema.sql`)**:
  - PostgreSQL tables (`rooms`, `room_items`) with Row Level Security (RLS), `ON DELETE CASCADE`, and Supabase Storage bucket (`zerologin-files`).
  - Automatic `pg_cron` job + database triggers (`trg_rooms_set_purge_after`, `mark_expired_rooms()`, `purge_rooms_after_24h()`) that automatically purge database records and storage files **24 hours after a room expires or is deleted**.

## Supabase Setup
1. Create a project in [Supabase](https://supabase.com).
2. Open **Database → Extensions** and enable `pg_cron` (and `pgcrypto` if not enabled).
3. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it.
4. Open `assets/js/config.js`, set `supabase.enabled = true`, and add your `url` and `anonKey`.
