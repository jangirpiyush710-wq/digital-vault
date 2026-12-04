/**
 * ZeroLogin — Sharing & QR Code Controller
 */

import { CONFIG } from './config.js';
import { renderQrSvg } from './qrcode.js';
import { showToast } from './notifications.js';

export function buildPublicRoomUrl(roomName) {
  const url = new URL('room.html', window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', roomName);
  return url.toString();
}

export function buildOwnerRoomUrl(roomName, ownerToken) {
  const url = new URL('room.html', window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', roomName);
  url.searchParams.set('owner', ownerToken);
  return url.toString();
}

export async function copyTextToClipboard(text, successTitle = 'Link Copied') {
  try {
    await navigator.clipboard.writeText(text);
    showToast({
      title: successTitle,
      message: 'Copied to your clipboard.',
      type: 'success',
    });
    return true;
  } catch {
    showToast({
      title: 'Copy Manually',
      message: 'Clipboard permission was blocked; please copy the link from the input field.',
      type: 'warning',
    });
    return false;
  }
}

export function initSharingPanel({
  roomName,
  linkInput,
  copyBtn,
  webShareBtn,
  qrContainer,
}) {
  const publicUrl = buildPublicRoomUrl(roomName);
  if (linkInput) linkInput.value = publicUrl;

  if (qrContainer && CONFIG.features.enableQrCodes) {
    qrContainer.innerHTML = renderQrSvg(publicUrl, 156);
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      copyTextToClipboard(publicUrl, 'ZeroLogin Link Copied');
    });
  }

  if (webShareBtn) {
    if (!CONFIG.features.enableWebShare) {
      webShareBtn.classList.add('hidden');
    } else {
      webShareBtn.addEventListener('click', async () => {
        if (navigator.share) {
          try {
            await navigator.share({
              title: `ZeroLogin: ${roomName}`,
              text: 'Open this temporary ZeroLogin room at zerologin.in.',
              url: publicUrl,
            });
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }
        await copyTextToClipboard(publicUrl, 'Link Copied (Web Share Unavailable)');
      });
    }
  }
}
