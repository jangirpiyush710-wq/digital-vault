/**
 * ZeroLogin — Toast Notifications & Confirmation Modals
 */

const TOAST_ICONS = {
  success: '✓',
  error: '✕',
  warning: '!',
  info: 'i',
};

function getToastContainer() {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'false');
    document.body.appendChild(container);
  }
  return container;
}

export function showToast({ title, message = '', type = 'info', duration = 4200 }) {
  const container = getToastContainer();
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const badge = document.createElement('span');
  badge.className = `badge badge--${type === 'error' ? 'danger' : type === 'success' ? 'active' : type}`;
  badge.textContent = TOAST_ICONS[type] || 'i';

  const body = document.createElement('div');
  body.className = 'toast__body';

  const titleEl = document.createElement('div');
  titleEl.className = 'toast__title';
  titleEl.textContent = title;
  body.appendChild(titleEl);

  if (message) {
    const msgEl = document.createElement('div');
    msgEl.className = 'toast__msg';
    msgEl.textContent = message;
    body.appendChild(msgEl);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn--ghost btn--sm';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => toast.remove());

  toast.append(badge, body, closeBtn);
  container.appendChild(toast);

  if (duration > 0) {
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, duration);
  }
  return toast;
}

export function showConfirmDialog({
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = false,
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const modal = document.createElement('div');
    modal.className = 'modal';

    const header = document.createElement('div');
    header.className = 'modal__header';

    const h2 = document.createElement('h2');
    h2.className = 'modal__title';
    h2.textContent = title;

    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'btn btn--ghost btn--sm';
    closeX.setAttribute('aria-label', 'Close dialog');
    closeX.textContent = '×';

    header.append(h2, closeX);

    const body = document.createElement('p');
    body.className = 'modal__body';
    body.textContent = message;

    const actions = document.createElement('div');
    actions.className = 'modal__actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn--secondary';
    cancelBtn.textContent = cancelText;

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = `btn ${danger ? 'btn--danger' : 'btn--primary'}`;
    confirmBtn.textContent = confirmText;

    actions.append(cancelBtn, confirmBtn);
    modal.append(header, body, actions);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    const cleanup = (result) => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(result);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') cleanup(false);
    };

    document.addEventListener('keydown', onKey);
    closeX.addEventListener('click', () => cleanup(false));
    cancelBtn.addEventListener('click', () => cleanup(false));
    confirmBtn.addEventListener('click', () => cleanup(true));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) cleanup(false);
    });

    confirmBtn.focus();
  });
}

export function showInfoModal({ title, paragraphs = [] }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const modal = document.createElement('div');
  modal.className = 'modal';

  const header = document.createElement('div');
  header.className = 'modal__header';

  const h2 = document.createElement('h2');
  h2.className = 'modal__title';
  h2.textContent = title;

  const closeX = document.createElement('button');
  closeX.type = 'button';
  closeX.className = 'btn btn--ghost btn--sm';
  closeX.setAttribute('aria-label', 'Close dialog');
  closeX.textContent = '×';

  header.append(h2, closeX);

  const body = document.createElement('div');
  body.className = 'modal__body';
  paragraphs.forEach((text, index) => {
    const p = document.createElement('p');
    p.textContent = text;
    if (index > 0) p.style.marginTop = '0.75rem';
    body.appendChild(p);
  });

  const actions = document.createElement('div');
  actions.className = 'modal__actions';
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'btn btn--primary';
  okBtn.textContent = 'Close';
  actions.appendChild(okBtn);

  modal.append(header, body, actions);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  const close = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  closeX.addEventListener('click', close);
  okBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  okBtn.focus();
}

export function showPasswordConfirmDialog({
  title,
  message,
  confirmText = 'Delete Room',
  cancelText = 'Cancel',
  placeholder = 'Enter room password to confirm',
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const modal = document.createElement('div');
    modal.className = 'modal';

    const header = document.createElement('div');
    header.className = 'modal__header';

    const h2 = document.createElement('h2');
    h2.className = 'modal__title';
    h2.textContent = title;

    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'btn btn--ghost btn--sm';
    closeX.setAttribute('aria-label', 'Close dialog');
    closeX.textContent = '×';

    header.append(h2, closeX);

    const body = document.createElement('p');
    body.className = 'modal__body';
    body.textContent = message;

    const inputWrap = document.createElement('div');
    inputWrap.style.marginBottom = '1rem';
    const pwdInput = document.createElement('input');
    pwdInput.type = 'password';
    pwdInput.className = 'input';
    pwdInput.placeholder = placeholder;
    pwdInput.autocomplete = 'current-password';
    inputWrap.appendChild(pwdInput);

    const actions = document.createElement('div');
    actions.className = 'modal__actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn--secondary';
    cancelBtn.textContent = cancelText;

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'btn btn--danger';
    confirmBtn.textContent = confirmText;

    const cleanup = (val) => {
      backdrop.remove();
      resolve(val);
    };

    closeX.addEventListener('click', () => cleanup(null));
    cancelBtn.addEventListener('click', () => cleanup(null));
    confirmBtn.addEventListener('click', () => cleanup(pwdInput.value));
    pwdInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        cleanup(pwdInput.value);
      } else if (e.key === 'Escape') {
        cleanup(null);
      }
    });

    actions.append(cancelBtn, confirmBtn);
    modal.append(header, body, inputWrap, actions);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    setTimeout(() => pwdInput.focus(), 50);
  });
}
