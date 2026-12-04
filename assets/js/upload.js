/**
 * ZeroLogin (zerologin.in) — Supabase Upload & Text Handler
 * Validates file size, count, room storage quota, and expiration
 * before storing File/Blob or Text payloads in Supabase PostgreSQL & Storage via StorageService.
 */

import { CONFIG } from './config.js';
import { StorageService } from './storage.js';
import { ExpirationService } from './expiration.js';
import { generateRandomHex, sanitizeFilename } from './security.js';
import { showToast } from './notifications.js';

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function isFileTypeAllowed(file) {
  if (CONFIG.allowedTypes.allowAnyFileType) {
    return true;
  }

  const name = (file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() : '';

  if (ext && CONFIG.allowedTypes.blockedExtensions.includes(ext)) {
    return false;
  }

  const mime = (file.type || '').toLowerCase();
  if (mime) {
    if (mime === 'text/html' || mime === 'application/javascript' || mime === 'text/javascript') {
      return false;
    }
    if (CONFIG.allowedTypes.mimePrefixes.some((p) => mime.startsWith(p))) {
      return true;
    }
    if (CONFIG.allowedTypes.exactMimes.includes(mime)) {
      return true;
    }
  }

  return Boolean(ext && CONFIG.allowedTypes.extensions.includes(ext));
}

function simulateProgress(onProgress) {
  if (!CONFIG.features.simulateUploadProgress) {
    onProgress(100);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let pct = 20;
    onProgress(pct);
    const timer = setInterval(() => {
      pct = Math.min(100, pct + 25);
      onProgress(pct);
      if (pct >= 100) {
        clearInterval(timer);
        resolve();
      }
    }, 65);
  });
}

export async function handleFileUpload(roomName, fileList, { onProgress, onComplete, onExpired }) {
  const files = Array.from(fileList || []);
  if (files.length === 0) {
    showToast({
      title: 'No Files Selected',
      message: 'Please select at least one file to upload.',
      type: 'warning',
    });
    return;
  }

  const room = await StorageService.getRoom(roomName);
  if (!room || ExpirationService.isExpired(room)) {
    await ExpirationService.expireRoom(roomName);
    if (onExpired) onExpired();
    return;
  }

  const existingFiles = await StorageService.getFiles(roomName);
  let currentCount = existingFiles.length;
  let currentBytes = existingFiles.reduce((sum, f) => sum + (f.size || 0), 0);

  let uploadedCount = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];

    const latestRoom = await StorageService.getRoom(roomName);
    if (!latestRoom || ExpirationService.isExpired(latestRoom)) {
      await ExpirationService.expireRoom(roomName);
      if (onExpired) onExpired();
      return;
    }

    if (currentCount >= CONFIG.limits.maxFilesPerRoom) {
      showToast({
        title: 'Item Limit Reached',
        message: `Maximum ${CONFIG.limits.maxFilesPerRoom} items per room.`,
        type: 'error',
      });
      break;
    }

    if (!isFileTypeAllowed(file)) {
      showToast({
        title: 'Unsupported File Type',
        message: `"${file.name}" is not an allowed file type in this prototype.`,
        type: 'error',
      });
      continue;
    }

    if (file.size > CONFIG.limits.maxFileSizeBytes) {
      showToast({
        title: 'File Too Large',
        message: `"${file.name}" exceeds the ${formatBytes(CONFIG.limits.maxFileSizeBytes)} per-file limit.`,
        type: 'error',
      });
      continue;
    }

    if (currentBytes + file.size > CONFIG.limits.maxRoomStorageBytes) {
      showToast({
        title: 'Room Storage Full',
        message: `Adding "${file.name}" would exceed the ${formatBytes(CONFIG.limits.maxRoomStorageBytes)} room limit.`,
        type: 'error',
      });
      continue;
    }

    try {
      await simulateProgress((pct) => {
        if (onProgress) onProgress(file.name, pct, i + 1, files.length);
      });

      const record = {
        id: `${roomName}_${Date.now()}_${generateRandomHex(6)}`,
        roomName,
        itemType: 'file',
        name: sanitizeFilename(file.name),
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploadedAt: Date.now(),
        blob: file,
      };

      await StorageService.saveFile(latestRoom, record);
      currentCount += 1;
      currentBytes += file.size;
      uploadedCount += 1;
    } catch (err) {
      showToast({
        title: 'Upload Failed',
        message: err.message || `Could not upload "${file.name}".`,
        type: 'error',
      });
    }
  }

  if (uploadedCount > 0) {
    showToast({
      title: uploadedCount === 1 ? 'File Uploaded' : `${uploadedCount} Files Uploaded`,
      message: 'Saved to your ZeroLogin room.',
      type: 'success',
    });
  }

  if (onComplete) await onComplete();
}

export async function handleTextSave(roomName, { title, content }, { onComplete, onExpired }) {
  const cleanContent = String(content || '');
  if (!cleanContent.trim()) {
    showToast({
      title: 'Empty Text',
      message: 'Please write some text before saving to the room.',
      type: 'warning',
    });
    return false;
  }

  if (cleanContent.length > CONFIG.allowedTypes.maxTextLength) {
    showToast({
      title: 'Text Too Long',
      message: `Maximum ${CONFIG.allowedTypes.maxTextLength.toLocaleString()} characters per note.`,
      type: 'error',
    });
    return false;
  }

  const room = await StorageService.getRoom(roomName);
  if (!room || ExpirationService.isExpired(room)) {
    await ExpirationService.expireRoom(roomName);
    if (onExpired) onExpired();
    return false;
  }

  const existingItems = await StorageService.getFiles(roomName);
  if (existingItems.length >= CONFIG.limits.maxFilesPerRoom) {
    showToast({
      title: 'Item Limit Reached',
      message: `Maximum ${CONFIG.limits.maxFilesPerRoom} items per room.`,
      type: 'error',
    });
    return false;
  }

  const textBlob = new Blob([cleanContent], { type: 'text/plain;charset=utf-8' });
  const currentBytes = existingItems.reduce((sum, f) => sum + (f.size || 0), 0);
  if (currentBytes + textBlob.size > CONFIG.limits.maxRoomStorageBytes) {
    showToast({
      title: 'Room Storage Full',
      message: `Saving this text would exceed the ${formatBytes(CONFIG.limits.maxRoomStorageBytes)} room limit.`,
      type: 'error',
    });
    return false;
  }

  const safeTitle = sanitizeFilename((title || '').trim() || `note-${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).replace(/[:\s]/g, '-')}`);
  const downloadName = safeTitle.endsWith('.txt') ? safeTitle : `${safeTitle}.txt`;

  const record = {
    id: `${roomName}_${Date.now()}_${generateRandomHex(6)}`,
    roomName,
    itemType: 'text',
    name: downloadName,
    displayTitle: (title || '').trim() || 'Text Note',
    textContent: cleanContent,
    size: textBlob.size,
    type: 'text/plain',
    uploadedAt: Date.now(),
    blob: textBlob,
  };

  try {
    await StorageService.saveFile(room, record);
    showToast({
      title: 'Text Saved to Room',
      message: 'Saved to your ZeroLogin room.',
      type: 'success',
    });
    if (onComplete) await onComplete();
    return true;
  } catch (err) {
    showToast({
      title: 'Could Not Save Text',
      message: err.message || 'Failed to save text note.',
      type: 'error',
    });
    return false;
}
}
