import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { API_BASE } from '../api/client';
import { useLang } from '../hooks/useLang';

// ALTCHA proof-of-work captcha: solved in a Web Worker on the visitor's machine, no cookies, no
// third party. Only shown when the server has it enabled (ALTCHA_HMAC_KEY); otherwise renders
// nothing and reports "no captcha needed" with onChange(null).
//
// The widget is loaded on demand so the pages without a form do not download it.
const WIDGET_LANG = { fr: 'fr-fr', en: 'en', pt: 'pt-br' };

let loading;
function loadWidget() {
  loading ??= Promise.all([
    import('altcha/external'),
    import('altcha/altcha.css'),
    import('altcha/workers/pbkdf2?worker'),
    import('altcha/i18n/fr-fr'),
    import('altcha/i18n/en'),
    import('altcha/i18n/pt-br'),
  ]).then(([, , worker]) => {
    // The external build ships without bundled workers (strict CSP): register the one we use.
    globalThis.$altcha.algorithms.set('PBKDF2/SHA-256', () => new worker.default());
  });
  return loading;
}

let status;
function captchaStatus() {
  status ??= fetch(`${API_BASE}/captcha`)
    .then((r) => (r.ok ? r.json() : { enabled: false }))
    .catch(() => ({ enabled: false }));
  return status;
}

const Captcha = forwardRef(function Captcha({ onChange }, ref) {
  const { lang } = useLang();
  const widget = useRef(null);
  const [enabled, setEnabled] = useState(null);

  useEffect(() => {
    let cancelled = false;
    captchaStatus().then(async ({ enabled: on }) => {
      if (on) await loadWidget();
      if (cancelled) return;
      setEnabled(on);
      onChange(on ? undefined : null); // undefined: not solved yet; null: not required
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = widget.current;
    if (!el) return undefined;
    // No behavioural data collection: the proof of work alone is enough here.
    el.configure?.({ humanInteractionSignature: false });
    const onState = (e) => onChange(e.detail?.state === 'verified' ? e.detail.payload : undefined);
    el.addEventListener('statechange', onState);
    return () => el.removeEventListener('statechange', onState);
  }, [enabled, onChange]);

  // A solution is accepted once: the form resets the widget after each submission.
  useImperativeHandle(ref, () => ({ reset: () => widget.current?.reset?.() }), []);

  if (!enabled) return null;
  return (
    <altcha-widget
      ref={widget}
      challenge={`${API_BASE}/captcha/challenge`}
      language={WIDGET_LANG[lang] ?? 'fr-fr'}
      name="altcha"
    />
  );
});

export default Captcha;
