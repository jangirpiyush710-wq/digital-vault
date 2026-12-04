/**
 * ZeroLogin (zerologin.in) — Multi-Format Google AdSense Manager
 *
 * AdSense Policy & Non-Intrusive UX Guarantees:
 * 1. Never renders live ads before Google AdSense approval (`enabled && approved` + valid IDs).
 * 2. Never uses popups, forced interstitials, or click-hijacking overlays.
 * 3. Supports Display, In-Feed, In-Article, Multiplex (autorelaxed), Dismissible Sticky Anchor,
 *    and Wide-Desktop Side Rails (>=1480px) cleanly separated from interactive controls.
 */

import { CONFIG } from './config.js';

const ADSENSE_SCRIPT_ID = 'zerologin-adsense-script';
const ANCHOR_DISMISSED_KEY = 'zerologin_anchor_ad_dismissed';

function isValidPublisherId(publisherId) {
  return (
    typeof publisherId === 'string' &&
    /^ca-pub-\d{10,20}$/.test(publisherId) &&
    !publisherId.includes('X')
  );
}

function isValidSlotId(slotId) {
  return typeof slotId === 'string' && /^\d{6,20}$/.test(slotId) && !/^0+$/.test(slotId);
}

function loadAdSenseScript(publisherId, enableAutoAds = true) {
  if (document.getElementById(ADSENSE_SCRIPT_ID)) return;

  const script = document.createElement('script');
  script.id = ADSENSE_SCRIPT_ID;
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(publisherId)}`;
  script.crossOrigin = 'anonymous';
  document.head.appendChild(script);

  if (enableAutoAds) {
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({
        google_ad_client: publisherId,
        enable_page_level_ads: true,
      });
    } catch {
      // Queued for AdSense bootstrap
    }
  }
}

function configureInsAttributes(ins, publisherId, slotId, adType) {
  ins.className = 'adsbygoogle';
  ins.style.display = 'block';
  ins.setAttribute('data-ad-client', publisherId);
  ins.setAttribute('data-ad-slot', slotId);

  switch (adType) {
    case 'in-article':
      ins.style.textAlign = 'center';
      ins.setAttribute('data-ad-layout', 'in-article');
      ins.setAttribute('data-ad-format', 'fluid');
      break;
    case 'in-feed':
      ins.setAttribute('data-ad-format', 'fluid');
      ins.setAttribute('data-ad-layout-key', '-fb+5w+4e-db+86');
      break;
    case 'multiplex':
      ins.setAttribute('data-ad-format', 'autorelaxed');
      break;
    case 'anchor':
      ins.setAttribute('data-ad-format', 'horizontal');
      ins.setAttribute('data-full-width-responsive', 'true');
      break;
    case 'rail':
      ins.style.width = '160px';
      ins.style.height = '600px';
      ins.setAttribute('data-ad-format', 'vertical');
      break;
    case 'display':
    default:
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      break;
  }
}

function renderResponsiveAdUnit(container, publisherId, slotId, adType = 'display') {
  container.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'ad-container__label';
  label.textContent = adType === 'multiplex' ? 'Sponsored Recommendations' : 'Advertisement';

  const ins = document.createElement('ins');
  configureInsAttributes(ins, publisherId, slotId, adType);

  container.append(label, ins);
  container.classList.remove('hidden');
  container.removeAttribute('aria-hidden');

  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch {
    // AdSense script handles queue once loaded
  }
}

function renderLayoutPlaceholder(container, slotKey, adType = 'display') {
  container.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'ad-container__label';
  label.textContent = `AdSense ${adType.toUpperCase()} Slot (${slotKey})`;

  const desc = document.createElement('p');
  desc.className = 'ad-container__desc';
  desc.textContent = 'Reserved non-intrusive ad container — activates automatically once AdSense approval & slot IDs are enabled.';

  container.append(label, desc);
  container.classList.remove('hidden');
  container.removeAttribute('aria-hidden');
}

function mountGlobalStickyAnchor(adConfig, canServeLiveAds) {
  if (!adConfig.enableStickyAnchor) return;
  try {
    if (sessionStorage.getItem(ANCHOR_DISMISSED_KEY) === '1') return;
  } catch {
    // Ignore storage restriction
  }

  const slotId = adConfig.slots?.globalBottomAnchor;
  const shouldRenderLive = canServeLiveAds && isValidSlotId(slotId);
  const shouldRenderPlaceholder = !shouldRenderLive && Boolean(adConfig.showLayoutPlaceholders);
  if (!shouldRenderLive && !shouldRenderPlaceholder) return;

  const anchorBar = document.createElement('aside');
  anchorBar.className = 'ad-anchor-bar';
  anchorBar.setAttribute('aria-label', 'Bottom advertisement banner');

  const inner = document.createElement('div');
  inner.className = 'ad-anchor-bar__inner';

  const slotHost = document.createElement('div');
  slotHost.className = 'ad-anchor-bar__slot';

  if (shouldRenderLive) {
    renderResponsiveAdUnit(slotHost, adConfig.publisherId, slotId, 'anchor');
  } else {
    renderLayoutPlaceholder(slotHost, 'globalBottomAnchor', 'anchor');
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ad-anchor-bar__close';
  closeBtn.setAttribute('aria-label', 'Dismiss bottom advertisement');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    anchorBar.remove();
    document.body.classList.remove('has-ad-anchor');
    try {
      sessionStorage.setItem(ANCHOR_DISMISSED_KEY, '1');
    } catch {
      // Ignore
    }
  });

  inner.append(slotHost, closeBtn);
  anchorBar.appendChild(inner);
  document.body.appendChild(anchorBar);
  document.body.classList.add('has-ad-anchor');
}

function mountDesktopSideRails(adConfig, canServeLiveAds) {
  if (!adConfig.enableSideRails) return;
  const sides = [
    { side: 'left', key: 'desktopRailLeft' },
    { side: 'right', key: 'desktopRailRight' },
  ];

  sides.forEach(({ side, key }) => {
    const slotId = adConfig.slots?.[key];
    const shouldRenderLive = canServeLiveAds && isValidSlotId(slotId);
    const shouldRenderPlaceholder = !shouldRenderLive && Boolean(adConfig.showLayoutPlaceholders);
    if (!shouldRenderLive && !shouldRenderPlaceholder) return;

    const rail = document.createElement('aside');
    rail.className = `ad-side-rail ad-side-rail--${side}`;
    rail.setAttribute('aria-label', `${side === 'left' ? 'Left' : 'Right'} sidebar advertisement`);

    if (shouldRenderLive) {
      renderResponsiveAdUnit(rail, adConfig.publisherId, slotId, 'rail');
    } else {
      renderLayoutPlaceholder(rail, key, 'rail');
    }

    document.body.appendChild(rail);
  });
}

export function initAds() {
  const adConfig = CONFIG.adsense || {};
  const canServeLiveAds =
    Boolean(adConfig.enabled) &&
    Boolean(adConfig.approved) &&
    isValidPublisherId(adConfig.publisherId);

  if (canServeLiveAds) {
    loadAdSenseScript(adConfig.publisherId, Boolean(adConfig.enableAutoAds));
  }

  const containers = document.querySelectorAll('[data-adsense-slot]');
  containers.forEach((container) => {
    const slotKey = container.getAttribute('data-adsense-slot');
    const adType = container.getAttribute('data-adsense-type') || 'display';
    const slotId = adConfig.slots?.[slotKey];

    if (canServeLiveAds && isValidSlotId(slotId)) {
      renderResponsiveAdUnit(container, adConfig.publisherId, slotId, adType);
      return;
    }

    if (adConfig.showLayoutPlaceholders) {
      renderLayoutPlaceholder(container, slotKey, adType);
      return;
    }

    // Before approval: keep ad containers hidden and zero-height so layout stays spotless
    container.innerHTML = '';
    container.classList.add('hidden');
    container.setAttribute('aria-hidden', 'true');
  });

  mountGlobalStickyAnchor(adConfig, canServeLiveAds);
  mountDesktopSideRails(adConfig, canServeLiveAds);
}
