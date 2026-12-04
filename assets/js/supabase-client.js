/**
 * ZeroLogin (zerologin.in) — Supabase Client Service
 * Handles all PostgreSQL (rooms, room_items) and Storage (zerologin-files) operations.
 * Expired and deleted rooms are automatically purged from the database after 24 hours.
 */

import { CONFIG } from './config.js';

let clientInstance = null;

export function isSupabaseConfigured() {
  const sb = CONFIG.supabase;
  return Boolean(
    sb &&
      sb.enabled &&
      sb.url &&
      sb.anonKey &&
      !sb.url.includes('YOUR_PROJECT_ID') &&
      !sb.anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

export async function getSupabaseClient() {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured yet. Set supabase.url and supabase.anonKey in assets/js/config.js.');
  }
  if (clientInstance) return clientInstance;

  let createClient;
  try {
    ({ createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'));
  } catch {
    ({ createClient } = await import('https://esm.sh/@supabase/supabase-js@2'));
  }
  clientInstance = createClient(CONFIG.supabase.url, CONFIG.supabase.anonKey);
  return clientInstance;
}

function mapRoomRow(data) {
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    hasPassword: data.has_password,
    passwordHash: data.password_hash,
    passwordSalt: data.password_salt,
    durationMinutes: data.duration_minutes,
    readOnly: data.read_only,
    createdAt: new Date(data.created_at).getTime(),
    expiresAt: new Date(data.expires_at).getTime(),
    purgeAfter: new Date(data.purge_after).getTime(),
    status: data.status,
    ownerTokenHash: data.owner_token_hash,
  };
}

function mapItemRow(row) {
  return {
    id: row.id,
    roomId: row.room_id,
    roomName: row.room_name,
    itemType: row.item_type,
    name: row.name,
    displayTitle: row.display_title,
    type: row.mime_type || 'application/octet-stream',
    size: Number(row.size_bytes || 0),
    textContent: row.text_content || '',
    storagePath: row.storage_path || null,
    uploadedAt: new Date(row.uploaded_at).getTime(),
  };
}

export const SupabaseService = {
  isConfigured: isSupabaseConfigured,

  async getRoom(roomName) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb
      .from('rooms')
      .select('*')
      .eq('name', roomName)
      .eq('status', 'active')
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) throw new Error(error.message);
    return mapRoomRow(data);
  },

  async createRoom(roomRecord) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb
      .from('rooms')
      .insert({
        name: roomRecord.name,
        has_password: roomRecord.hasPassword,
        password_hash: roomRecord.passwordHash,
        password_salt: roomRecord.passwordSalt,
        duration_minutes: roomRecord.durationMinutes,
        read_only: roomRecord.readOnly,
        owner_token_hash: roomRecord.ownerTokenHash,
        status: 'active',
        created_at: new Date(roomRecord.createdAt).toISOString(),
        expires_at: new Date(roomRecord.expiresAt).toISOString(),
        purge_after: new Date(roomRecord.expiresAt + 24 * 60 * 60 * 1000).toISOString(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message || 'Failed to create room in Supabase.');
    return mapRoomRow(data);
  },

  async setRoomPassword(roomName, ownerTokenHash, passwordHash, passwordSalt) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc('set_room_password', {
      p_room_name: roomName,
      p_owner_token_hash: ownerTokenHash,
      p_password_hash: passwordHash,
      p_password_salt: passwordSalt,
    });
    if (error) throw new Error(error.message || 'Failed to set room password.');
    return Boolean(data);
  },

  async deleteRoomByOwner(roomName, ownerTokenHash, passwordHash = null) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc('delete_room_by_owner', {
      p_room_name: roomName,
      p_owner_token_hash: ownerTokenHash,
      p_password_hash: passwordHash,
    });
    if (error) throw new Error(error.message || 'Failed to delete room in Supabase.');
    return Boolean(data);
  },

  async markExpiredRooms() {
    const sb = await getSupabaseClient();
    const { error } = await sb.rpc('mark_expired_rooms');
    if (error) throw new Error(error.message);
    return true;
  },

  async getFiles(roomName) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb
      .from('room_items')
      .select('*')
      .eq('room_name', roomName)
      .order('uploaded_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(mapItemRow);
  },

  async getFile(itemId) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb
      .from('room_items')
      .select('*')
      .eq('id', itemId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapItemRow(data) : null;
  },

  async uploadFile(room, record) {
    const sb = await getSupabaseClient();
    const storagePath = `${room.name}/${Date.now()}_${record.name}`;

    const { error: uploadErr } = await sb.storage
      .from(CONFIG.supabase.bucket)
      .upload(storagePath, record.blob, {
        contentType: record.type || 'application/octet-stream',
        upsert: false,
      });
    if (uploadErr) throw new Error(uploadErr.message || 'Failed to upload file to Supabase Storage.');

    const { data, error: insertErr } = await sb
      .from('room_items')
      .insert({
        room_id: room.id,
        room_name: room.name,
        item_type: 'file',
        name: record.name,
        mime_type: record.type || 'application/octet-stream',
        size_bytes: record.size,
        storage_path: storagePath,
      })
      .select()
      .single();

    if (insertErr) {
      await sb.storage.from(CONFIG.supabase.bucket).remove([storagePath]).catch(() => {});
      throw new Error(insertErr.message || 'Failed to save file metadata to Supabase.');
    }
    return mapItemRow(data);
  },

  async saveTextNote(room, record) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb
      .from('room_items')
      .insert({
        room_id: room.id,
        room_name: room.name,
        item_type: 'text',
        name: record.name,
        display_title: record.displayTitle,
        mime_type: 'text/plain',
        size_bytes: record.size,
        text_content: record.textContent,
      })
      .select()
      .single();
    if (error) throw new Error(error.message || 'Failed to save text note to Supabase.');
    return mapItemRow(data);
  },

  async deleteFile(itemId, roomName, ownerTokenHash) {
    const sb = await getSupabaseClient();
    const { data: storagePath, error } = await sb.rpc('delete_room_item_by_owner', {
      p_item_id: itemId,
      p_room_name: roomName,
      p_owner_token_hash: ownerTokenHash,
    });
    if (error) throw new Error(error.message || 'Failed to delete item from Supabase.');
    if (storagePath) {
      await sb.storage.from(CONFIG.supabase.bucket).remove([storagePath]).catch(() => {});
    }
    return true;
  },

  async getSignedDownloadUrl(storagePath) {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.storage
      .from(CONFIG.supabase.bucket)
      .createSignedUrl(storagePath, 60, { download: true });
    if (error) throw new Error(error.message || 'Failed to generate download URL.');
    return data.signedUrl;
  },
};
