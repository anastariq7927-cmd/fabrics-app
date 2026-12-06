import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDownload, faMagnifyingGlass, faTrash } from '@fortawesome/free-solid-svg-icons';
import { api } from '../api/client';

// Requests from data subjects (GDPR art. 15, 17, 20): find everything tied to an e-mail address,
// export it as JSON for the person, or erase it. Every action is written to the access log.
export default function PrivacyAdmin({ token }) {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState('');
  const [result, setResult] = useState(null);
  const [state, setState] = useState({ status: 'idle' });

  async function search(e) {
    e.preventDefault();
    setState({ status: 'loading' });
    setResult(null);
    try {
      setResult(await api.admin.dataSubject(token, email.trim()));
      setState({ status: 'idle' });
    } catch (err) {
      setState({ status: 'error', message: err.message });
    }
  }

  function download() {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `donnees-${result.email}-${result.exported_at.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function erase() {
    const typed = window.prompt(t('admin.rgpd.confirmErase', { email: result.email }));
    if (typed?.trim().toLowerCase() !== result.email) return;
    setState({ status: 'loading' });
    try {
      const counts = await api.admin.eraseDataSubject(token, result.email);
      setResult(null);
      setState({ status: 'done', message: t('admin.rgpd.erased', counts) });
    } catch (err) {
      setState({ status: 'error', message: err.message });
    }
  }

  const total = result ? result.contact_messages.length + result.fabrication_requests.length : 0;

  return (
    <>
      <div className="admin__head">
        <h1 className="headline">{t('admin.rgpd.title')}</h1>
      </div>
      <p className="muted" style={{ maxWidth: 680 }}>
        {t('admin.rgpd.lead')}
      </p>

      <form className="form" onSubmit={search} style={{ maxWidth: 520, marginTop: 24 }}>
        <div className="field">
          <label htmlFor="subject-email">{t('admin.rgpd.email')}</label>
          <input
            id="subject-email"
            type="email"
            className="input"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" className="btn btn--primary btn--sm" disabled={state.status === 'loading'}>
            <FontAwesomeIcon icon={faMagnifyingGlass} /> {t('admin.rgpd.search')}
          </button>
        </div>
      </form>

      {state.status === 'error' && <div className="alert alert--error" style={{ marginTop: 16 }}>{state.message}</div>}
      {state.status === 'done' && <div className="alert alert--success" style={{ marginTop: 16 }}>{state.message}</div>}

      {result && (
        <section className="panel" style={{ marginTop: 24 }}>
          <p>
            <strong>{result.email}</strong> — {t('admin.rgpd.found', {
              messages: result.contact_messages.length,
              requests: result.fabrication_requests.length,
            })}
          </p>
          <ul className="list" style={{ marginTop: 12 }}>
            {result.contact_messages.map((m) => (
              <li key={m.id} className="muted small">
                {new Date(m.created_at).toLocaleDateString(i18n.language)} · {t('admin.messages')} · {m.name}
              </li>
            ))}
            {result.fabrication_requests.map((r) => (
              <li key={r.id} className="muted small">
                {new Date(r.created_at).toLocaleDateString(i18n.language)} · {r.reference} · {r.status}
              </li>
            ))}
          </ul>
          <div className="btn-row" style={{ marginTop: 16 }}>
            <button type="button" className="btn btn--ghost btn--sm" onClick={download}>
              <FontAwesomeIcon icon={faDownload} /> {t('admin.rgpd.export')}
            </button>
            {total > 0 && (
              <button type="button" className="btn btn--ghost btn--sm tone-error" onClick={erase}>
                <FontAwesomeIcon icon={faTrash} /> {t('admin.rgpd.erase')}
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
