/**
 * ZeroLogin (zerologin.in) — File Download Handler (Supabase Storage + Text Notes)
 */

import { StorageService } from './storage.js';
import { ExpirationService } from './expiration.js';
import { showToast } from './notifications.js';

export async function downloadVaultFile(roomName, fileId, { onExpired } = {}) {
  const room = await StorageService.getRoom(roomName);
  if (!room || ExpirationService.isExpired(room)) {
    await ExpirationService.expireRoom(roomName);
    if (onExpired) onExpired();
    return;
  }

  try {
    const record = await StorageService.getFile(fileId);
    if (!record || record.roomName !== roomName) {
      showToast({
        title: 'File Not Found',
        message: 'This item is no longer available.',
        type: 'error',
      });
      return;
    }

    if (record.itemType === 'text') {
      const blob = new Blob([record.textContent || ''], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = record.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      return;
    }

    const signedUrl = await StorageService.getDownloadUrl(record.storagePath);
    const link = document.createElement('a');
    link.href = signedUrl;
    link.download = record.name;
    link.target = '_blank';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (err) {
    showToast({
      title: 'Download Error',
      message: err.message || 'Unable to download file right now.',
      type: 'error',
    });
  }
}
