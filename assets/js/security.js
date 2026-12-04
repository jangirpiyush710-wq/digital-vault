/**
 * VAULT — Client-Side Security Utilities (Phase 1 Prototype)
 * Uses Web Crypto API (SHA-256 + random salt) so plain-text passwords
 * are never stored in LocalStorage, with a pure-JS SHA-256 fallback
 * if tested over a non-secure HTTP origin.
 *
 * NOTE: Client-side hashing in a local prototype is for UI/UX testing only
 * and does not replace server-side authentication in Phase 2.
 */

import { CONFIG } from './config.js';

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Pure-JS SHA-256 fallback for non-secure HTTP contexts where crypto.subtle is unavailable
function sha256Fallback(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const asciiBitLength = ascii.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export function generateRandomHex(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return toHex(bytes);
}

export async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return toHex(digest);
  }
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return sha256Fallback(binary);
}

export async function hashPassword(password) {
  const salt = generateRandomHex(16);
  const hash = await sha256Hex(`${salt}:${password}`);
  return { salt, hash };
}

export async function verifyPassword(password, salt, expectedHash) {
  if (!password || !salt || !expectedHash) return false;
  const computed = await sha256Hex(`${salt}:${password}`);
  return computed === expectedHash;
}

export async function generateOwnerCredentials() {
  const token = generateRandomHex(18);
  const tokenHash = await sha256Hex(token);
  return { token, tokenHash };
}

export async function verifyOwnerToken(token, expectedHash) {
  if (!token || !expectedHash) return false;
  const computed = await sha256Hex(token);
  return computed === expectedHash;
}

export function markRoomUnlocked(roomName) {
  try {
    sessionStorage.setItem(`${CONFIG.storage.sessionUnlockPrefix}${roomName}`, '1');
  } catch {
    // Ignore sessionStorage errors in restricted contexts
  }
}

export function isRoomUnlocked(roomName) {
  try {
    return sessionStorage.getItem(`${CONFIG.storage.sessionUnlockPrefix}${roomName}`) === '1';
  } catch {
    return false;
  }
}

export function clearRoomUnlock(roomName) {
  try {
    sessionStorage.removeItem(`${CONFIG.storage.sessionUnlockPrefix}${roomName}`);
  } catch {
    // Ignore
  }
}

export function sanitizeFilename(name) {
  return String(name || 'unnamed-file').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
}
