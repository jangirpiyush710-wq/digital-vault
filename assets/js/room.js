/**
 * ZeroLogin (zerologin.in) — Room Controller
 * Handles room lookup, password verification gate, live countdown,
 * file uploads/downloads, sharing/QR code, and owner-only management.
 */

import { CONFIG } from './config.js';
import { StorageService } from './storage.js';
import { ExpirationService } from './expiration.js';
import {
  hashPassword,
  verifyPassword,
  verifyOwnerToken,
  sha256Hex,
  isRoomUnlocked,
  markRoomUnlocked,
} from './security.js';
import { handleFileUpload, handleTextSave, formatBytes } from './upload.js';
import { downloadVaultFile } from './download.js';
import { initSharingPanel, buildPublicRoomUrl, buildOwnerRoomUrl, copyTextToClipboard } from './sharing.js';
import { showToast, showConfirmDialog, showPasswordConfirmDialog } from './notifications.js';
import { SupabaseService } from './supabase-client.js';

let activeThumbnailUrls = [];

function revokeThumbnails() {
  for (const url of activeThumbnailUrls) {
    URL.revokeObjectURL(url);
  }
  activeThumbnailUrls = [];
}

function resolveRoomName() {
  const params = new URLSearchParams(window.location.search);
  const queryRoom = params.get('room');
  if (queryRoom) return queryRoom.trim();

  const hash = window.location.hash || '';
  const match = hash.match(/#\/vault\/([a-zA-Z0-9-]+)/);
  return match ? match[1].trim() : '';
}

function redirectToExpired(roomName, reason = 'expired') {
  const url = new URL('expired.html', window.location.href);
  if (roomName) url.searchParams.set('room', roomName);
  url.searchParams.set('reason', reason);
  window.location.replace(url.toString());
}

function getFileIconSvg(mimeType, fileName) {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (mimeType.startsWith('image/')) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>`;
  }
  if (mimeType === 'application/pdf' || ext === 'pdf') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>`;
  }
  if (mimeType.startsWith('audio/')) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
  }
  if (mimeType.startsWith('video/')) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`;
  }
  if (ext === 'zip' || mimeType.includes('zip')) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;
}

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const roomName = resolveRoomName();

  if (!roomName) {
    redirectToExpired('', 'invalid');
    return;
  }

  if (!StorageService.isStorageAvailable()) {
    showToast({
      title: 'Storage Service Unavailable',
      message: 'Cloud storage is currently unavailable. Please try again shortly.',
      type: 'error',
      duration: 0,
    });
    return;
  }

  await ExpirationService.cleanupAllExpired().catch(() => {});
  let room = null;
  try {
    room = await StorageService.getRoom(roomName);
  } catch (err) {
    const headerRoomName = document.getElementById('room-name-display');
    if (headerRoomName) headerRoomName.textContent = 'Connection Error';
    showToast({
      title: 'Connection Error',
      message: err.message || 'Could not load room right now.',
      type: 'error',
      duration: 0,
    });
    return;
  }

  if (!room || ExpirationService.isExpired(room)) {
    if (room) await ExpirationService.expireRoom(roomName);
    redirectToExpired(roomName, room ? 'expired' : 'not_found');
    return;
  }

  const providedOwnerToken = params.get('owner');
  const isOwner = providedOwnerToken
    ? await verifyOwnerToken(providedOwnerToken, room.ownerTokenHash)
    : false;

  if (params.get('created') === '1' && isOwner) {
    markRoomUnlocked(roomName);
    showToast({
      title: 'Room Created',
      message: `Room "${roomName}" is active for ${room.durationMinutes} minutes.`,
      type: 'success',
    });
  }

  // Elements
  const headerRoomName = document.getElementById('room-name-display');
  const headerRemaining = document.getElementById('header-remaining-time');
  const roleBadge = document.getElementById('room-role-badge');
  const countdownBanner = document.getElementById('countdown-banner');
  const countdownDisplay = document.getElementById('countdown-display');

  const passwordGate = document.getElementById('password-gate');
  const roomWorkspace = document.getElementById('room-workspace');
  const gateRoomName = document.getElementById('gate-room-name');
  const gateForm = document.getElementById('password-gate-form');
  const gateInput = document.getElementById('gate-password');
  const gateToggle = document.getElementById('gate-toggle-password');
  const gateError = document.getElementById('gate-error');

  if (headerRoomName) headerRoomName.textContent = room.name;
  if (gateRoomName) gateRoomName.textContent = room.name;
  document.title = `${room.name} — ZeroLogin`;

  if (roleBadge) {
    roleBadge.textContent = isOwner ? 'Owner Access' : 'Visitor Access';
    roleBadge.className = `badge ${isOwner ? 'badge--info' : 'badge--neutral'}`;
  }

  const showWorkspace = async () => {
    passwordGate.classList.add('hidden');
    roomWorkspace.classList.remove('hidden');
    await initWorkspace({ room, isOwner, ownerToken: providedOwnerToken });
  };

  // Start countdown immediately (even on gate, so expiration is always enforced)
  ExpirationService.startWatcher(room, {
    onTick: (remainingMs, formatted) => {
      if (countdownDisplay) countdownDisplay.textContent = formatted;
      if (headerRemaining) headerRemaining.textContent = `${formatted} left`;
      if (countdownBanner) {
        countdownBanner.classList.toggle(
          'countdown-banner--urgent',
          remainingMs <= CONFIG.expiration.urgentThresholdMs
        );
      }
    },
    onExpire: () => {
      revokeThumbnails();
      redirectToExpired(roomName, 'expired');
    },
  });

  if (room.hasPassword && !isRoomUnlocked(roomName) && !isOwner) {
    passwordGate.classList.remove('hidden');
    roomWorkspace.classList.add('hidden');

    gateToggle.addEventListener('click', () => {
      const isPwd = gateInput.type === 'password';
      gateInput.type = isPwd ? 'text' : 'password';
      gateToggle.setAttribute('aria-label', isPwd ? 'Hide password' : 'Show password');
    });

    gateForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const entered = gateInput.value;
      const ok = await verifyPassword(entered, room.passwordSalt, room.passwordHash);
      if (!ok) {
        gateError.textContent = 'Incorrect password. Please try again.';
        gateError.classList.remove('hidden');
        showToast({
          title: 'Incorrect Password',
          message: 'The password you entered does not match this ZeroLogin room.',
          type: 'error',
        });
        gateInput.focus();
        return;
      }
      gateError.classList.add('hidden');
      markRoomUnlocked(roomName);
      showToast({
        title: 'Room Unlocked',
        message: `You now have access to "${room.name}".`,
        type: 'success',
      });
      await showWorkspace();
    });
  } else {
    await showWorkspace();
  }

  window.addEventListener('beforeunload', revokeThumbnails);
});

async function initWorkspace({ room, isOwner, ownerToken }) {
  const tabUpload = document.getElementById('tab-upload-files');
  const tabText = document.getElementById('tab-write-text');
  const panelUpload = document.getElementById('panel-upload-files');
  const panelText = document.getElementById('panel-write-text');
  const textForm = document.getElementById('write-text-form');
  const textTitleInput = document.getElementById('text-note-title');
  const textContentInput = document.getElementById('text-note-content');

  const switchMode = (mode) => {
    const isUpload = mode === 'upload';
    tabUpload.classList.toggle('is-active', isUpload);
    tabUpload.setAttribute('aria-selected', String(isUpload));
    tabText.classList.toggle('is-active', !isUpload);
    tabText.setAttribute('aria-selected', String(!isUpload));
    panelUpload.classList.toggle('hidden', !isUpload);
    panelText.classList.toggle('hidden', isUpload);
  };

  if (tabUpload && tabText) {
    tabUpload.addEventListener('click', () => switchMode('upload'));
    tabText.addEventListener('click', () => switchMode('text'));
  }

  const dropzone = document.getElementById('upload-dropzone');
  const fileInput = document.getElementById('file-input');
  const browseBtn = document.getElementById('browse-files-btn');
  const progressBox = document.getElementById('upload-progress-box');
  const progressLabel = document.getElementById('upload-progress-label');
  const progressFill = document.getElementById('upload-progress-fill');

  const filesListEl = document.getElementById('files-list');
  const totalFilesEl = document.getElementById('stat-total-files');
  const usedStorageEl = document.getElementById('stat-used-storage');
  const remainingStorageEl = document.getElementById('stat-remaining-storage');
  const limitsHintEl = document.getElementById('upload-limits-hint');

  if (limitsHintEl) {
    limitsHintEl.textContent = `Max ${formatBytes(CONFIG.limits.maxFileSizeBytes)} per file • ${formatBytes(CONFIG.limits.maxRoomStorageBytes)} per room • Up to ${CONFIG.limits.maxFilesPerRoom} files`;
  }

  // Edit lock: visitors retain view/copy/download access, while the owner keeps management access.
  if (room.readOnly && !isOwner) {
    const modeTabs = document.querySelector('.mode-tabs');
    const uploadPanel = document.getElementById('panel-upload-files');
    const textPanel = document.getElementById('panel-write-text');
    const progressPanel = document.getElementById('upload-progress-box');
    [modeTabs, uploadPanel, textPanel, progressPanel].forEach((el) => {
      if (el) el.classList.add('hidden');
    });
    const readOnlyNote = document.createElement('div');
    readOnlyNote.className = 'read-only-notice';
    readOnlyNote.textContent = 'This ZeroLogin room is read-only. You can view, copy and download its contents.';
    const contentsHeading = document.querySelector('#files-list')?.previousElementSibling;
    if (contentsHeading?.parentNode) contentsHeading.parentNode.insertBefore(readOnlyNote, contentsHeading);
  }

  const renderFiles = async () => {
    revokeThumbnails();
    let files = [];
    try {
      files = await StorageService.getFiles(room.name);
    } catch (err) {
      showToast({
        title: 'Storage Read Error',
        message: err.message || 'Unable to load room items right now.',
        type: 'error',
      });
      return;
    }

    const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
    const remainingBytes = Math.max(0, CONFIG.limits.maxRoomStorageBytes - totalBytes);

    if (totalFilesEl) totalFilesEl.textContent = `${files.length} / ${CONFIG.limits.maxFilesPerRoom}`;
    if (usedStorageEl) usedStorageEl.textContent = formatBytes(totalBytes);
    if (remainingStorageEl) remainingStorageEl.textContent = formatBytes(remainingBytes);

    filesListEl.innerHTML = '';

    if (files.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `<p>No files uploaded yet. Drop files above to store them in this ZeroLogin room.</p>`;
      filesListEl.appendChild(empty);
      return;
    }

    for (const file of files) {
      const row = document.createElement('div');
      row.className = 'file-row';

      const main = document.createElement('div');
      main.className = 'file-row__main';

      const thumb = document.createElement('div');
      thumb.className = 'file-thumb';
      if (file.type && file.type.startsWith('image/') && file.blob) {
        const thumbUrl = URL.createObjectURL(file.blob);
        activeThumbnailUrls.push(thumbUrl);
        const img = document.createElement('img');
        img.src = thumbUrl;
        img.alt = file.name;
        thumb.appendChild(img);
      } else {
        thumb.innerHTML = getFileIconSvg(file.type || '', file.name);
      }

      const details = document.createElement('div');
      details.className = 'file-row__details';

      const isTextNote = file.itemType === 'text';

      const nameEl = document.createElement('div');
      nameEl.className = 'file-row__name';
      nameEl.textContent = isTextNote ? (file.displayTitle || 'Text Note') : file.name;

      const metaEl = document.createElement('div');
      metaEl.className = 'file-row__meta';
      metaEl.textContent = isTextNote
        ? `Text Note • ${(file.textContent || '').length} chars • ${formatTime(file.uploadedAt)}`
        : `${formatBytes(file.size)} • Uploaded ${formatTime(file.uploadedAt)}`;

      details.append(nameEl, metaEl);

      if (isTextNote && file.textContent) {
        const previewEl = document.createElement('div');
        previewEl.className = 'text-note-preview';
        previewEl.textContent = file.textContent;
        details.appendChild(previewEl);
      }

      main.append(thumb, details);

      const actions = document.createElement('div');
      actions.className = 'file-row__actions';

      if (isTextNote && file.textContent) {
        const copyTextBtn = document.createElement('button');
        copyTextBtn.type = 'button';
        copyTextBtn.className = 'btn btn--ghost btn--sm';
        copyTextBtn.textContent = 'Copy Text';
        copyTextBtn.setAttribute('aria-label', `Copy text from ${file.displayTitle || 'Text Note'}`);
        copyTextBtn.addEventListener('click', () => {
          copyTextToClipboard(file.textContent, 'Text Copied');
        });
        actions.appendChild(copyTextBtn);
      }

      const downloadBtn = document.createElement('button');
      downloadBtn.type = 'button';
      downloadBtn.className = 'btn btn--secondary btn--sm';
      downloadBtn.textContent = 'Download';
      downloadBtn.setAttribute('aria-label', `Download ${file.name}`);
      downloadBtn.addEventListener('click', () => {
        downloadVaultFile(room.name, file.id, {
          onExpired: () => redirectToExpired(room.name, 'expired'),
        });
      });
      actions.appendChild(downloadBtn);

      if (isOwner) {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'btn btn--danger btn--sm';
        deleteBtn.textContent = 'Delete';
        deleteBtn.setAttribute('aria-label', `Delete ${file.name}`);
        deleteBtn.addEventListener('click', async () => {
          const confirmed = await showConfirmDialog({
            title: 'Delete File',
            message: `Remove "${file.name}" from this room? This cannot be undone.`,
            confirmText: 'Delete File',
            danger: true,
          });
          if (!confirmed) return;

          const ownerHash = await sha256Hex(ownerToken);
          await StorageService.deleteFile(file.id, room.name, ownerHash);
          showToast({
            title: 'File Deleted',
            message: `"${file.name}" was removed from this room.`,
            type: 'info',
          });
          await renderFiles();
        });
        actions.appendChild(deleteBtn);
      }

      row.append(main, actions);
      filesListEl.appendChild(row);
    }
  };

  const processUpload = async (fileList) => {
    progressBox.classList.remove('hidden');
    await handleFileUpload(room.name, fileList, {
      onProgress: (name, pct, idx, total) => {
        progressLabel.textContent = `Uploading (${idx}/${total}): ${name} — ${pct}%`;
        progressFill.style.width = `${pct}%`;
      },
      onComplete: async () => {
        progressBox.classList.add('hidden');
        progressFill.style.width = '0%';
        await renderFiles();
      },
      onExpired: () => redirectToExpired(room.name, 'expired'),
    });
  };

  browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', async () => {
    if (fileInput.files && fileInput.files.length > 0) {
      await processUpload(fileInput.files);
      fileInput.value = '';
    }
  });

  let dragDepth = 0;
  dropzone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth += 1;
    dropzone.classList.add('is-dragover');
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    dropzone.classList.add('is-dragover');
  });

  dropzone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropzone.classList.remove('is-dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    dropzone.classList.remove('is-dragover');
  });

  if (textForm) {
    textForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saved = await handleTextSave(
        room.name,
        { title: textTitleInput.value, content: textContentInput.value },
        {
          onComplete: async () => {
            textTitleInput.value = '';
            textContentInput.value = '';
            await renderFiles();
          },
          onExpired: () => redirectToExpired(room.name, 'expired'),
        }
      );
      if (saved) textContentInput.focus();
    });
  }

  dropzone.addEventListener('drop', async (e) => {
    const dtFiles = e.dataTransfer?.files;
    if (dtFiles && dtFiles.length > 0) {
      await processUpload(dtFiles);
    }
  });

  initSharingPanel({
    roomName: room.name,
    linkInput: document.getElementById('share-link-input'),
    copyBtn: document.getElementById('copy-link-btn'),
    webShareBtn: document.getElementById('web-share-btn'),
    qrContainer: document.getElementById('qr-code-container'),
  });

  // Owner Management Panel
  const ownerPanel = document.getElementById('owner-management-panel');
  if (isOwner && ownerPanel) {
    ownerPanel.classList.remove('hidden');

    const ownerMetaCreated = document.getElementById('owner-meta-created');
    const ownerMetaExpires = document.getElementById('owner-meta-expires');
    const ownerMetaSecurity = document.getElementById('owner-meta-security');
    const copyOwnerLinkBtn = document.getElementById('copy-owner-link-btn');
    const copyPublicLinkOwnerBtn = document.getElementById('copy-public-link-owner-btn');
    const deleteVaultBtn = document.getElementById('delete-vault-btn');

    if (ownerMetaCreated) {
      ownerMetaCreated.textContent = new Date(room.createdAt).toLocaleString();
    }
    if (ownerMetaExpires) {
      ownerMetaExpires.textContent = new Date(room.expiresAt).toLocaleString();
    }
    if (ownerMetaSecurity) {
      ownerMetaSecurity.textContent = room.hasPassword ? 'Password Protected (Owner-Only Delete)' : 'Open Access (No Password)';
    }

    if (copyOwnerLinkBtn) {
      copyOwnerLinkBtn.addEventListener('click', () => {
        copyTextToClipboard(buildOwnerRoomUrl(room.name, ownerToken), 'Private Owner Link Copied');
      });
    }

    if (copyPublicLinkOwnerBtn) {
      copyPublicLinkOwnerBtn.addEventListener('click', () => {
        copyTextToClipboard(buildPublicRoomUrl(room.name), 'Public Visitor Link Copied');
      });
    }

    const addPwdSection = document.getElementById('add-password-section');
    const addPwdForm = document.getElementById('add-password-form');
    const newPwdInput = document.getElementById('new-room-password');
    const toggleNewPwdBtn = document.getElementById('toggle-new-room-password');

    if (addPwdSection) {
      addPwdSection.classList.toggle('hidden', Boolean(room.hasPassword));
    }

    if (toggleNewPwdBtn && newPwdInput) {
      toggleNewPwdBtn.addEventListener('click', () => {
        const isPwd = newPwdInput.type === 'password';
        newPwdInput.type = isPwd ? 'text' : 'password';
        toggleNewPwdBtn.setAttribute('aria-label', isPwd ? 'Hide password' : 'Show password');
      });
    }

    if (addPwdForm && newPwdInput) {
      addPwdForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pwd = newPwdInput.value.trim();
        if (pwd.length < 3) {
          showToast({
            title: 'Password Too Short',
            message: 'Please enter at least 3 characters.',
            type: 'warning',
          });
          newPwdInput.focus();
          return;
        }

        const { hash, salt } = await hashPassword(pwd);
        const ownerHash = await sha256Hex(ownerToken);
        const ok = await StorageService.setRoomPassword(room.name, ownerHash, hash, salt);
        if (ok) {
          room.hasPassword = true;
          room.passwordHash = hash;
          room.passwordSalt = salt;
        }

        if (ownerMetaSecurity) {
          ownerMetaSecurity.textContent = 'Password Protected (Owner-Only Delete)';
        }
        if (addPwdSection) addPwdSection.classList.add('hidden');
        newPwdInput.value = '';
        showToast({
          title: 'Password Added',
          message: 'Room is now password-protected. Only the owner can delete this room.',
          type: 'success',
        });
      });
    }

    if (deleteVaultBtn) {
      deleteVaultBtn.addEventListener('click', async () => {
        if (room.hasPassword) {
          const enteredPwd = await showPasswordConfirmDialog({
            title: 'Owner Password Verification',
            message: `This room is password-protected. Only the owner can delete "${room.name}". Enter the room password to permanently delete it (database records auto-purge in 24h):`,
            confirmText: 'Verify & Delete Room',
            placeholder: 'Enter room password',
          });
          if (enteredPwd === null) return;

          const ok = await verifyPassword(enteredPwd, room.passwordSalt, room.passwordHash);
          if (!ok) {
            showToast({
              title: 'Incorrect Password',
              message: 'Only the owner with the correct password can delete this room.',
              type: 'error',
            });
            return;
          }
          const ownerHash = await sha256Hex(ownerToken);
          const pwdHash = await sha256Hex(`${room.passwordSalt}:${enteredPwd}`);
          await StorageService.deleteRoom(room.name, ownerHash, pwdHash);
        } else {
          const confirmed = await showConfirmDialog({
            title: 'Delete Complete Room',
            message: `Permanently delete "${room.name}" and all of its files? Database records auto-purge within 24 hours.`,
            confirmText: 'Delete Room',
            danger: true,
          });
          if (!confirmed) return;

          const ownerHash = await sha256Hex(ownerToken);
          await StorageService.deleteRoom(room.name, ownerHash, null);
        }

        revokeThumbnails();
        redirectToExpired(room.name, 'deleted');
      });
    }
  }

  await renderFiles();
}
