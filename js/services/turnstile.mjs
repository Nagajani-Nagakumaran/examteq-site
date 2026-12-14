// Public site key; the verification secret remains in Supabase.
export const SITE_KEY = '0x4AAAAAAGvLl-qMBHx3sWzO';
const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading;

export function loadTurnstile(page = window, doc = document) {
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    const timer = setTimeout(() => reject(new Error('Security check timed out')), 15000);
    const fail = () => { clearTimeout(timer); reject(new Error('Security check unavailable')); };
    script.src = scriptUrl;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      try {
        page.turnstile.ready(() => { clearTimeout(timer); resolve(page.turnstile); });
      } catch { fail(); }
    };
    doc.head.append(script);
  });
  return loading;
}

// Each form owns its widget and token. Never reuse a token after an attempt.
export function createVerification(container, notice, load = loadTurnstile, now = Date.now) {
  let api, widgetId, starting, token = '', expires = 0;
  const clear = message => { token = ''; expires = 0; notice.textContent = message; };
  const unavailable = 'Security check unavailable. Reload the page or email info@examteq.com.';
  function reset() {
    clear('Complete the security check before sending.');
    if (widgetId !== undefined) {
      try { api.reset(widgetId); } catch { clear(unavailable); }
    }
  }
  return {
    start() {
      if (!starting) {
        clear('Loading security check…');
        starting = Promise.resolve().then(load).then(client => {
          api = client;
          widgetId = api.render(container, {
            sitekey: SITE_KEY, action: 'booking', size: 'flexible', theme: 'light',
            'response-field': false,
            callback(value) {
              if (typeof value !== 'string' || !value || value.length > 2048) {
                clear(unavailable); return;
              }
              token = value; expires = now() + 300000;
              notice.textContent = 'Security check completed.';
            },
            'expired-callback': () => clear('Security check expired. Complete the new check.'),
            'timeout-callback': () => clear('Security check timed out. Please try again.'),
            'error-callback': () => { clear(unavailable); return true; },
            'unsupported-callback': () => clear(unavailable),
          });
        }).catch(() => clear(unavailable));
      }
      return starting;
    },
    takeToken() {
      if (!token) return '';
      if (now() >= expires) { reset(); return ''; }
      const value = token;
      clear('Security check used.');
      return value;
    },
    reset,
  };
}
