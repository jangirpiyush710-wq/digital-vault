/**
 * ZeroLogin (zerologin.in) — Create Room Controller
 */

import { CONFIG } from './config.js';
import { StorageService } from './storage.js';
import { ExpirationService } from './expiration.js';
import { hashPassword, generateOwnerCredentials, clearRoomUnlock } from './security.js';
import { showToast } from './notifications.js';

async function validateRoomName(rawName) {
  const name = rawName.trim();
  if (!name) {
    return { valid: false, message: 'Room name is required.' };
  }
  if (name.length < CONFIG.limits.roomNameMinLength) {
    return {
      valid: false,
      message: `Room name must be at least ${CONFIG.limits.roomNameMinLength} characters.`,
    };
  }
  if (name.length > CONFIG.limits.roomNameMaxLength) {
    return {
      valid: false,
      message: `Room name must be ${CONFIG.limits.roomNameMaxLength} characters or fewer.`,
    };
  }
  if (!CONFIG.limits.roomNamePattern.test(name)) {
    return {
      valid: false,
      message: 'Use letters, numbers, and hyphens only (no spaces or special characters).',
    };
  }

  const existing = StorageService.isStorageAvailable() ? await StorageService.getRoom(name).catch(() => null) : null;
  if (existing && !ExpirationService.isExpired(existing)) {
    return {
      valid: true,
      exists: true,
      existingRoom: existing,
      message: existing.hasPassword
        ? `"${name}" already exists (password required). Submit to enter.`
        : `"${name}" already exists. Submit to enter.`,
    };
  }

  return { valid: true, exists: false, message: `"${name}" is available.` };
}

document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('create-vault-form');
  if (!form) return;

  const roomInput = document.getElementById('room-name');
  const routePreview = document.getElementById('route-preview');
  const statusEl = document.getElementById('room-name-status');
  const passwordInput = document.getElementById('vault-password');
  const togglePwdBtn = document.getElementById('toggle-password');
  const submitBtn = document.getElementById('create-submit-btn');

  if (!StorageService.isStorageAvailable()) {
    showToast({
      title: 'Storage Service Unavailable',
      message: 'Cloud storage is currently unavailable. Please try again shortly.',
      type: 'error',
      duration: 0,
    });
  }

  await ExpirationService.cleanupAllExpired().catch(() => {});

  const defaultBtnHtml = submitBtn.innerHTML;
  const hasArrowSpan = Boolean(submitBtn.querySelector('span'));

  const updateRoomValidationUI = async () => {
    const raw = roomInput.value.trim();
    routePreview.textContent = `zerologin.in/${raw || 'your-page-name'}`;

    if (!raw) {
      statusEl.textContent = '';
      statusEl.className = 'validation-msg hidden';
      submitBtn.innerHTML = defaultBtnHtml;
      return false;
    }

    const result = await validateRoomName(raw);
    statusEl.textContent = result.message;
    statusEl.className = `validation-msg ${result.valid ? 'validation-msg--success' : 'validation-msg--error'}`;
    if (result.valid && result.exists) {
      submitBtn.innerHTML = hasArrowSpan ? 'Enter <span>→</span>' : 'Enter Room';
    } else {
      submitBtn.innerHTML = defaultBtnHtml;
    }
    return result.valid;
  };

  roomInput.addEventListener('input', updateRoomValidationUI);

  togglePwdBtn.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    togglePwdBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    togglePwdBtn.setAttribute('aria-pressed', String(isPassword));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!StorageService.isStorageAvailable()) {
      showToast({
        title: 'Storage Service Unavailable',
        message: 'Cloud storage is currently unavailable. Please try again shortly.',
        type: 'error',
      });
      return;
    }

    await ExpirationService.cleanupAllExpired().catch(() => {});

    const roomName = roomInput.value.trim();
    const check = await validateRoomName(roomName);
    if (!check.valid) {
      statusEl.textContent = check.message;
      statusEl.className = 'validation-msg validation-msg--error';
      roomInput.focus();
      showToast({
        title: 'Invalid Room Name',
        message: check.message,
        type: 'error',
      });
      return;
    }

    if (check.exists) {
      clearRoomUnlock(roomName);
      const targetUrl = new URL('room.html', window.location.href);
      targetUrl.searchParams.set('room', roomName);
      window.location.href = targetUrl.toString();
      return;
    }

    const selectedDuration = Number(
      form.querySelector('input[name="expiration"]:checked')?.value ||
        CONFIG.expiration.defaultDurationMinutes
    );

    if (!CONFIG.expiration.durationsMinutes.includes(selectedDuration)) {
      showToast({
        title: 'Invalid Duration',
        message: 'Please choose one of the available expiry times.',
        type: 'error',
      });
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating Room...';

    try {
      const password = passwordInput.value;
      let passwordHash = null;
      let passwordSalt = null;

      if (password.length > 0) {
        const hashed = await hashPassword(password);
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      }

      const { token: ownerToken, tokenHash: ownerTokenHash } = await generateOwnerCredentials();
      const createdAt = Date.now();
      const expiresAt = createdAt + selectedDuration * 60 * 1000;

      const roomRecord = {
        name: roomName,
        hasPassword: Boolean(passwordHash),
        passwordHash,
        passwordSalt,
        durationMinutes: selectedDuration,
        readOnly: Boolean(document.getElementById('edit-lock')?.checked),
        createdAt,
        expiresAt,
        status: 'active',
        ownerTokenHash,
      };

      await StorageService.createRoom(roomRecord);

      const targetUrl = new URL('room.html', window.location.href);
      targetUrl.searchParams.set('room', roomName);
      targetUrl.searchParams.set('owner', ownerToken);
      targetUrl.searchParams.set('created', '1');
      window.location.href = targetUrl.toString();
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create My Room';
      showToast({
        title: 'Could Not Create Room',
        message: err.message || 'An unexpected error occurred.',
        type: 'error',
      });
    }
  });
});
