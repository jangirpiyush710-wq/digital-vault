/**
 * ZeroLogin (zerologin.in) — Shared Application Bootstrap
 * Runs startup expiration cleanup, mobile navigation toggle,
 * scroll-reveal animations, AdSense placement, and footer modals.
 */

import { ExpirationService } from './expiration.js';
import { initAds } from './ads.js';
import { showInfoModal } from './notifications.js';

const FOOTER_CONTENT = {
  about: {
    title: 'About ZeroLogin (zerologin.in)',
    paragraphs: [
      'ZeroLogin is a temporary file and note sharing platform built around one core idea: "Share anything. Anywhere. No login required."',
      'Supports instant temporary cloud rooms for notes and up to 5 files (20 MB each) with automatic 24-hour cleanup after room expiry or deletion.',
    ],
  },
  privacy: {
    title: 'Privacy Policy — ZeroLogin',
    paragraphs: [
      'ZeroLogin requires no account, email, or sign-up. Passwords are hashed client-side using Web Crypto API (SHA-256 + random salt) before storage.',
      'When a ZeroLogin room expires or is deleted by its owner, it becomes immediately inaccessible and its database records and files are automatically purged within 24 hours.',
    ],
  },
  terms: {
    title: 'Terms of Service — ZeroLogin',
    paragraphs: [
      'ZeroLogin (zerologin.in) provides temporary sharing spaces for notes and files with configurable expiration (10m, 30m, 1h, 2h, or 5h).',
      'Do not use temporary rooms for permanent backups. Expired or deleted rooms are permanently purged from the database after 24 hours.',
    ],
  },
  contact: {
    title: 'Contact & Support',
    paragraphs: [
      'Domain: zerologin.in',
      'Need help with temporary rooms or expired links? Reach out to support@zerologin.in.',
    ],
  },
};

function applyTheme(isLight) {
  document.body.classList.toggle('light-mode', isLight);
  const toggleBtn = document.getElementById('theme-toggle');
  if (toggleBtn) {
    toggleBtn.textContent = isLight ? '☾' : '☼';
    toggleBtn.setAttribute('aria-pressed', String(isLight));
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isLight ? '#f5f6ff' : '#090b25');
  }
}

function initTheme() {
  let savedTheme = 'dark';
  try {
    savedTheme = localStorage.getItem('zerologin_theme') || 'dark';
  } catch {
    savedTheme = 'dark';
  }
  applyTheme(savedTheme === 'light');

  const toggleBtn = document.getElementById('theme-toggle');
  toggleBtn?.addEventListener('click', () => {
    const nextIsLight = !document.body.classList.contains('light-mode');
    applyTheme(nextIsLight);
    try {
      localStorage.setItem('zerologin_theme', nextIsLight ? 'light' : 'dark');
    } catch {
      // Ignore storage restrictions
    }
  });
}

function initMobileMenu() {
  const toggleBtn = document.getElementById('nav-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  const backdrop = document.getElementById('mobile-nav-backdrop');
  if (!toggleBtn || !mobileMenu) return;

  const isTextIcon = toggleBtn.children.length === 0;

  const setOpenState = (open) => {
    mobileMenu.classList.toggle('is-open', open);
    mobileMenu.setAttribute('aria-hidden', String(!open));
    if (backdrop) {
      backdrop.classList.toggle('is-open', open);
      backdrop.setAttribute('aria-hidden', String(!open));
    }
    document.body.classList.toggle('mobile-menu-open', open);
    toggleBtn.setAttribute('aria-expanded', String(open));
    toggleBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    if (isTextIcon) {
      toggleBtn.textContent = open ? '✕' : '☰';
    }
  };

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const nextOpen = !mobileMenu.classList.contains('is-open');
    setOpenState(nextOpen);
  });

  if (backdrop) {
    backdrop.addEventListener('click', () => setOpenState(false));
  }

  mobileMenu.querySelectorAll('a, button').forEach((item) => {
    item.addEventListener('click', () => setOpenState(false));
  });

  document.addEventListener('click', (e) => {
    if (
      mobileMenu.classList.contains('is-open') &&
      !mobileMenu.contains(e.target) &&
      !toggleBtn.contains(e.target)
    ) {
      setOpenState(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mobileMenu.classList.contains('is-open')) {
      setOpenState(false);
      toggleBtn.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 860 && mobileMenu.classList.contains('is-open')) {
      setOpenState(false);
    }
  });
}

function initScrollAnimations() {
  const targets = document.querySelectorAll('.reveal-on-scroll');
  if (!targets.length) return;

  if (!('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
  );

  targets.forEach((el) => observer.observe(el));
}

function initFooterModals() {
  document.querySelectorAll('[data-modal-key]').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      const key = trigger.getAttribute('data-modal-key');
      const content = FOOTER_CONTENT[key];
      if (content) showInfoModal(content);
    });
  });
}

export async function initApp() {
  initTheme();
  initMobileMenu();
  initScrollAnimations();
  initAds();
  initFooterModals();

  try {
    await ExpirationService.cleanupAllExpired();
    ExpirationService.startGlobalCleanup();
  } catch {
    // Storage errors are handled cleanly in page-specific modules
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initApp();
  });
} else {
  initApp();
}
