(() => {
  'use strict';

  let installPrompt = null;
  let popup;

  const isInstalled = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  function hidePopup() {
    if (popup) popup.classList.remove('fs-show');
  }

  function showPopup() {
    if (isInstalled()) return;

    try {
      const dismissed = Number(localStorage.getItem('fs_pwa_dismissed') || 0);
      if (Date.now() - dismissed < 3 * 24 * 60 * 60 * 1000) return;
    } catch (_) {}

    popup?.classList.add('fs-show');
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    hidePopup();
    try { localStorage.removeItem('fs_pwa_dismissed'); } catch (_) {}
  });

  document.addEventListener('DOMContentLoaded', () => {
    popup = document.getElementById('fsPwaInstall');

    if (!popup || isInstalled()) return;

    popup.querySelector('.fs-pwa-close').addEventListener('click', () => {
      hidePopup();
      try { localStorage.setItem('fs_pwa_dismissed', String(Date.now())); } catch (_) {}
    });

    popup.querySelector('.fs-pwa-x').addEventListener('click', () => {
      hidePopup();
      try { localStorage.setItem('fs_pwa_dismissed', String(Date.now())); } catch (_) {}
    });

    popup.querySelector('.fs-pwa-install').addEventListener('click', async () => {
      if (installPrompt) {
        installPrompt.prompt();
        const result = await installPrompt.userChoice;
        installPrompt = null;

        if (result.outcome === 'accepted') {
          hidePopup();
        }
        return;
      }

      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const message = ios
        ? 'Untuk memasang RANZ APP, tekan tombol Share di browser lalu pilih Add to Home Screen.'
        : 'Buka menu browser (⋮), lalu pilih Install app atau Tambahkan ke layar utama jika tersedia.';

      alert(message);
    });

    setTimeout(showPopup, 1800);

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .catch(error => console.warn('[RANZ PWA]', error));
    }
  });
})();
