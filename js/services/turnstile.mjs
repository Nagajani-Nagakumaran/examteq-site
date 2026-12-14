// Public site key; the verification secret remains in Supabase.
export const SITE_KEY = '0x4AAAAAAGvLl-qMBHx3sWzO';
const callbackName = 'examteqTurnstileLoaded';
const scriptUrl = `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=${callbackName}`;
let loading;

export function loadTurnstile(page = window, doc = document) {
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    let settled = false;
    const finish = (error, api) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Leave a harmless callback for a script that completes after timeout.
      page[callbackName] = () => {};
      script.onerror = null;
      if (error) reject(error); else resolve(api);
    };
    const timer = setTimeout(() => finish(new Error('Security check timed out')), 15000);
    // Register before insertion; script.onload alone does not guarantee API readiness.
    page[callbackName] = () => {
      const api = page.turnstile;
      if (typeof api?.render !== 'function' || typeof api?.reset !== 'function') {
        finish(new Error('Security check API unavailable')); return;
      }
      finish(null, api);
    };
    script.src = scriptUrl;
    script.async = true;
    script.onerror = () => finish(new Error('Security check script failed to load'));
    try { doc.head.append(script); } catch { finish(new Error('Security check script unavailable')); }
  });
  return loading;
}

// Each form owns its widget and token. Never reuse a token after an attempt.
export function createVerification(container, notice, load = loadTurnstile, now = Date.now) {
  let api, widgetId, starting, token = '', expires = 0;
  const clear = message => { token = ''; expires = 0; notice.textContent = message; };
  const unavailable = 'Verification unavailable.';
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
            'error-callback': code => {
              clear(unavailable);
              console.warn('Turnstile error:', /^\d{6}$/.test(String(code)) ? String(code) : 'unknown');
              return true;
            },
            'unsupported-callback': () => clear(unavailable),
          });
        }).catch(error => {
          clear(unavailable);
          console.warn('Turnstile setup failed:', error instanceof Error ? error.message : 'Unknown error');
        });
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
