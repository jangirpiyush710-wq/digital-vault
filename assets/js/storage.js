/**
 * ZeroLogin (zerologin.in) — StorageService (100% Supabase Backend)
 * All room metadata, text notes, and files are stored in Supabase.
 * No localStorage or IndexedDB is used for rooms or files.
 */

import { SupabaseService } from './supabase-client.js';
import { clearRoomUnlock } from './security.js';

export const StorageService = {
  isStorageAvailable() {
    return SupabaseService.isConfigured();
  },

  async getRoom(roomName) {
    return SupabaseService.getRoom(roomName);
  },

  async createRoom(roomRecord) {
    return SupabaseService.createRoom(roomRecord);
  },

  async setRoomPassword(roomName, ownerTokenHash, passwordHash, passwordSalt) {
    return SupabaseService.setRoomPassword(roomName, ownerTokenHash, passwordHash, passwordSalt);
  },

  async deleteRoom(roomName, ownerTokenHash, passwordHash = null) {
    clearRoomUnlock(roomName);
    return SupabaseService.deleteRoomByOwner(roomName, ownerTokenHash, passwordHash);
  },

  async saveFile(room, fileRecord) {
    if (fileRecord.itemType === 'text') {
      return SupabaseService.saveTextNote(room, fileRecord);
    }
    return SupabaseService.uploadFile(room, fileRecord);
  },

  async getFiles(roomName) {
    return SupabaseService.getFiles(roomName);
  },

  async getFile(itemId) {
    return SupabaseService.getFile(itemId);
  },

  async deleteFile(itemId, roomName, ownerTokenHash) {
    return SupabaseService.deleteFile(itemId, roomName, ownerTokenHash);
  },

  async getDownloadUrl(storagePath) {
    return SupabaseService.getSignedDownloadUrl(storagePath);
  },

  async cleanupExpiredRooms() {
    if (!SupabaseService.isConfigured()) return [];
    await SupabaseService.markExpiredRooms();
    return [];
  },
};
