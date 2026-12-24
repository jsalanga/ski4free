/** Registers offline support in production builds only, so development never serves stale files. */
export function registerPwa() { if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Offline mode unavailable', e))); }
