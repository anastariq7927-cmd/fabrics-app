import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock } from '@fortawesome/free-solid-svg-icons';
import { supabase } from '../lib/supabase';

// Email + password sign-in shared by /admin and /interne. With `resetRedirect`, it also offers
// "forgot password": Supabase emails a link back to that URL, where the new password is chosen.
export default function Login({ title, resetRedirect }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    if (forgot) {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetRedirect });
      if (err) setError(t('auth.resetError'));
      else setNotice(t('auth.resetSent'));
    } else {
      const { error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) setError(t('admin.loginError'));
    }
    setBusy(false);
  }

  return (
    <div className="login">
      <form className="panel form" onSubmit={submit}>
        <div style={{ textAlign: 'center' }}>
          <img src="/img/emblem.png" alt="" width="44" height="44" style={{ margin: '0 auto 16px' }} />
          <h1 className="title">{forgot ? t('auth.resetTitle') : title}</h1>
        </div>
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input id="login-email" type="email" className="input" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {!forgot && (
          <div className="field">
            <label htmlFor="login-password">{t('admin.password')}</label>
            <input id="login-password" type="password" className="input" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        )}
        {error && <div className="alert alert--error">{error}</div>}
        {notice && <div className="alert alert--success">{notice}</div>}
        <button type="submit" className="btn btn--primary" disabled={busy}>
          <FontAwesomeIcon icon={faLock} />
          {forgot ? t('auth.resetSend') : t('admin.signIn')}
        </button>
        {resetRedirect && (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setForgot((f) => !f);
              setError(null);
              setNotice(null);
            }}
          >
            {forgot ? t('auth.backToLogin') : t('auth.forgot')}
          </button>
        )}
        <Link to="/" style={{ textAlign: 'center', fontSize: 14 }}>
          ← FabriCS
        </Link>
      </form>
    </div>
  );
}
