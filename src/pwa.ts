import { Capacitor } from '@capacitor/core';

/** Registra o service worker só na web (HTTPS ou localhost) e nunca dentro do WebView nativo do Capacitor. */
export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (Capacitor.isNativePlatform()) return;
  const host = location.hostname;
  const secure = location.protocol === 'https:' || host === 'localhost' || host === '127.0.0.1';
  if (!secure) return;
  const base = import.meta.env.BASE_URL;
  const start = () => { navigator.serviceWorker.register(base + 'sw.js', { scope: base }).catch(() => undefined); };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
}
