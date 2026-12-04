/**
 * ZeroLogin (zerologin.in) — Automatic Expiration Service
 * Compares Supabase room expiresAt timestamps against Date.now().
 * Expired rooms are marked in Supabase and auto-purged after 24 hours by pg_cron.
 */

import { StorageService } from './storage.js';
import { clearRoomUnlock } from './security.js';

export const ExpirationService = {
  isExpired(room) {
    if (!room) return true;
    if (room.status === 'expired' || room.status === 'deleted') return true;
    return Date.now() >= Number(room.expiresAt);
  },

  getRemainingMs(room) {
    if (!room) return 0;
    return Math.max(0, Number(room.expiresAt) - Date.now());
  },

  formatRemaining(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) {
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  },

  async expireRoom(roomName) {
    clearRoomUnlock(roomName);
    await StorageService.cleanupExpiredRooms().catch(() => {});
  },

  async cleanupAllExpired() {
    return StorageService.cleanupExpiredRooms();
  },

  startGlobalCleanup(intervalMs = 30000) {
    if (this._globalCleanupTimer) return;
    const runCleanup = () => {
      this.cleanupAllExpired().catch(() => {});
    };
    this._globalCleanupTimer = setInterval(runCleanup, intervalMs);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') runCleanup();
    });
  },

  startWatcher(room, { onTick, onExpire }) {
    let stopped = false;
    let intervalId = null;

    const check = async () => {
      if (stopped) return;
      if (!room || this.isExpired(room)) {
        stop();
        await this.expireRoom(room?.name);
        if (onExpire) onExpire();
        return;
      }
      const remainingMs = this.getRemainingMs(room);
      if (onTick) onTick(remainingMs, this.formatRemaining(remainingMs));
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        check();
      }
    };

    const stop = () => {
      stopped = true;
      if (intervalId) clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };

    check();
    intervalId = setInterval(check, 1000);
    document.addEventListener('visibilitychange', onVisibility);

    return stop;
  },
};
