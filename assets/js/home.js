/* Homepage-only interactions: Tutorial Video, Stationary-Grid FAQ Accordion & Cursor-Reactive Animations */
document.addEventListener('DOMContentLoaded', () => {
  // 1. Tutorial Video Loader
  const video = document.getElementById('tutorial-video');
  const placeholder = document.querySelector('.video-placeholder');
  if (video && placeholder) {
    const showVideo = () => {
      video.style.display = 'block';
      placeholder.style.display = 'none';
    };
    const showPlaceholder = () => {
      video.style.display = 'none';
      placeholder.style.display = 'flex';
    };

    if (video.readyState >= 1) {
      showVideo();
    } else {
      video.addEventListener('loadedmetadata', showVideo, { once: true });
      video.addEventListener('canplay', showVideo, { once: true });
    }

    let failedSources = 0;
    const sources = video.querySelectorAll('source');
    const onError = () => {
      failedSources += 1;
      if (!sources.length || failedSources >= sources.length) {
        showPlaceholder();
      }
    };
    video.addEventListener('error', showPlaceholder);
    sources.forEach((src) => src.addEventListener('error', onError));
  }

  // 2. Screen-Wide Cursor Glow & Airy Left/Right Floating Motion for Create Button
  const createBtn = document.getElementById('create-submit-btn');
  const heroArt = document.getElementById('hero-parallax-stage');
  const prefersReducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = () =>
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (hasFinePointer() && !prefersReducedMotion()) {
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let rafPending = false;

    const updatePointerEffects = () => {
      rafPending = false;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      document.body.style.setProperty('--mx', `${targetX}px`);
      document.body.style.setProperty('--my', `${targetY}px`);

      const normX = (targetX / vw - 0.5) * 2;
      const normY = (targetY / vh - 0.5) * 2;

      if (createBtn) {
        const rect = createBtn.getBoundingClientRect();
        const btnCenterX = rect.left + rect.width / 2;
        const btnCenterY = rect.top + rect.height / 2;
        const dist = Math.hypot(targetX - btnCenterX, targetY - btnCenterY);
        const maxDist = Math.hypot(vw, vh) * 0.65;
        const proximity = Math.max(0, 1 - dist / maxDist);

        const shiftX = (normX * 7).toFixed(2);
        const shiftY = (normY * 3.5).toFixed(2);
        const glowStrength = (0.38 + proximity * 0.52).toFixed(2);

        document.body.style.setProperty('--btn-shift-x', `${shiftX}px`);
        document.body.style.setProperty('--btn-shift-y', `${shiftY}px`);
        document.body.style.setProperty('--btn-glow', glowStrength);
      }

      if (heroArt) {
        heroArt.style.transform = `translate3d(${(normX * 10).toFixed(2)}px, ${(normY * 7).toFixed(2)}px, 0)`;
      }
    };

    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        targetX = e.clientX;
        targetY = e.clientY;
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(updatePointerEffects);
        }
      },
      { passive: true }
    );
  }

  // 3. Synchronized FAQ Accordion (Single Active Item, Stationary Question Cards, Smooth Hover & Tap)
  const faqContainer = document.getElementById('faq-accordion');
  if (!faqContainer) return;

  const cards = Array.from(faqContainer.querySelectorAll('.faq-card'));
  if (!cards.length) return;

  let activeIndex = -1;
  let closeTimer = null;
  let lastTouchTime = 0;

  const syncAccordionState = (nextIndex) => {
    activeIndex = typeof nextIndex === 'number' ? nextIndex : -1;

    cards.forEach((card, idx) => {
      const isOpen = idx === activeIndex;
      const btn = card.querySelector('.faq-question');
      const panel = card.querySelector('.faq-answer-wrap');

      card.classList.toggle('is-open', isOpen);
      if (btn) btn.setAttribute('aria-expanded', String(isOpen));
      if (panel) panel.setAttribute('aria-hidden', String(!isOpen));
    });
  };

  const clearPendingClose = () => {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  cards.forEach((card, index) => {
    const btn = card.querySelector('.faq-question');

    card.addEventListener(
      'touchstart',
      () => {
        lastTouchTime = Date.now();
      },
      { passive: true }
    );

    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        clearPendingClose();
        const nextIndex = activeIndex === index ? -1 : index;
        syncAccordionState(nextIndex);
      });
    }

    card.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (!hasFinePointer()) return;
      if (Date.now() - lastTouchTime < 600) return;

      clearPendingClose();
      if (activeIndex !== index) {
        syncAccordionState(index);
      }
    });

    card.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (!hasFinePointer()) return;
      if (Date.now() - lastTouchTime < 600) return;

      clearPendingClose();
      closeTimer = setTimeout(() => {
        if (activeIndex === index) {
          syncAccordionState(-1);
        }
      }, 110);
    });
  });

  document.addEventListener('click', (e) => {
    if (activeIndex !== -1 && !faqContainer.contains(e.target)) {
      clearPendingClose();
      syncAccordionState(-1);
    }
  });

  syncAccordionState(-1);
});
