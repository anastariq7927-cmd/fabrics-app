import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowRightFromBracket,
  faCalendarDays,
  faCartShopping,
  faKey,
  faLightbulb,
  faTableColumns,
  faUser,
  faUserGroup,
} from '@fortawesome/free-solid-svg-icons';
import { detectLang, LANGUAGES } from '../i18n';
import { supabase } from '../lib/supabase';
import { api } from '../api/client';
import { authLanding } from '../lib/authLanding';
import { useAuthSession } from '../hooks/useAuthSession';
import Login from '../components/Login';
import PeoplePage from './PeoplePage';
import TasksPage from './TasksPage';
import PurchasesPage from './PurchasesPage';
import IdeasPage from './IdeasPage';
import CalendarPage from './CalendarPage';
import { TeamProvider, useTeam } from './TeamContext';
import { Avatar, Sheet, errorText } from './ui';
import '../styles/team.css';

// Sections of the area, in menu order (French slugs, like the rest of the site).
const SECTIONS = [
  { path: 'taches', icon: faTableColumns, label: 'team.nav.tasks' },
  { path: 'achats', icon: faCartShopping, label: 'team.nav.purchases' },
  { path: 'idees', icon: faLightbulb, label: 'team.nav.ideas' },
  { path: 'calendrier', icon: faCalendarDays, label: 'team.nav.calendar' },
  { path: 'equipe', icon: faUserGroup, label: 'team.nav.people' },
];

function LangSwitch() {
  const { i18n } = useTranslation();
  const switchTo = (code) => {
    try {
      localStorage.setItem('lang', code);
    } catch {
      // ignore: preference just won't persist
    }
    i18n.changeLanguage(code);
  };
  return (
    <div className="lang-switch" role="group" aria-label="Language">
      {LANGUAGES.map((l) => (
        <button key={l.code} type="button" aria-pressed={i18n.language === l.code} title={l.label} onClick={() => switchTo(l.code)}>
          {l.short}
        </button>
      ))}
    </div>
  );
}

function PasswordForm({ onDone, submitLabel }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (password !== confirm) return setError(t('team.password.mismatch'));
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError(t('team.password.error'));
    else onDone();
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="new-password">{t('team.password.new')}</label>
        <input id="new-password" type="password" className="input" required minLength={12} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <span className="field-hint">{t('team.password.hint')}</span>
      </div>
      <div className="field">
        <label htmlFor="confirm-password">{t('team.password.confirm')}</label>
        <input id="confirm-password" type="password" className="input" required minLength={12} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      <button type="submit" className="btn btn--primary" disabled={busy}>
        <FontAwesomeIcon icon={faKey} />
        {submitLabel}
      </button>
    </form>
  );
}

// First visit from an invitation (or a reset link): choose the password before anything else.
function ChoosePassword({ type, email, onDone }) {
  const { t } = useTranslation();
  return (
    <div className="login">
      <div className="panel">
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <img src="/img/emblem.png" alt="" width="44" height="44" style={{ margin: '0 auto 16px' }} />
          <h1 className="title">{t(type === 'invite' ? 'team.password.welcome' : 'team.password.resetTitle')}</h1>
          <p className="muted" style={{ marginTop: 8 }}>{email}</p>
        </div>
        <PasswordForm onDone={onDone} submitLabel={t('team.password.save')} />
      </div>
    </div>
  );
}

function AccountSheet({ open, onClose, me, person, signOut }) {
  const { t } = useTranslation();
  const [changing, setChanging] = useState(false);
  const [saved, setSaved] = useState(false);
  const close = () => {
    setChanging(false);
    setSaved(false);
    onClose();
  };
  return (
    <Sheet open={open} title={t('team.account.title')} onClose={close}>
      <div className="account">
        {person && <Avatar person={person} size={48} />}
        <div>
          <strong>{person?.name}</strong>
          <p className="muted">{me.email}</p>
          <span className="badge">{t(`team.roles.${me.team.role}`)}</span>
        </div>
      </div>
      {saved && <div className="alert alert--success">{t('team.password.saved')}</div>}
      {changing ? (
        <PasswordForm
          submitLabel={t('team.password.save')}
          onDone={() => {
            setChanging(false);
            setSaved(true);
          }}
        />
      ) : (
        <div className="btn-row">
          <button type="button" className="btn btn--ghost" onClick={() => setChanging(true)}>
            <FontAwesomeIcon icon={faKey} />
            {t('team.password.change')}
          </button>
          <button type="button" className="btn btn--ghost" onClick={signOut}>
            <FontAwesomeIcon icon={faArrowRightFromBracket} />
            {t('admin.signOut')}
          </button>
        </div>
      )}
    </Sheet>
  );
}

// The people page also refreshes the shared list, so pickers elsewhere see the changes.
function PeopleRoute({ onSelfChanged, onPersonChanged }) {
  const { token, me, reloadPeople } = useTeam();
  return (
    <PeoplePage
      token={token}
      me={me}
      onSelfChanged={onSelfChanged}
      onPersonChanged={(p) => {
        onPersonChanged(p);
        reloadPeople();
      }}
      onPeopleChanged={reloadPeople}
    />
  );
}

function Shell({ me, token, signOut, refreshMe }) {
  const { t } = useTranslation();
  const [accountOpen, setAccountOpen] = useState(false);
  const [person, setPerson] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.team
      .me(token)
      .then((data) => setPerson(data.person))
      .catch((err) => setError(errorText(t, err)));
  }, [token, me.team.role, t]);

  const nav = SECTIONS.map((s) => (
    <NavLink key={s.path} to={`/interne/${s.path}`}>
      <FontAwesomeIcon icon={s.icon} />
      <span>{t(s.label)}</span>
    </NavLink>
  ));

  return (
    <div className="team">
      <header className="admin__bar team__bar">
        <div className="container container--wide">
          <Link to="/interne" className="nav__brand">
            <img src="/img/emblem.png" alt="" />
            {t('team.title')}
          </Link>
          <nav className="team__nav team__nav--top">{nav}</nav>
          <div className="team__tools">
            <LangSwitch />
            <button type="button" className="team__me" onClick={() => setAccountOpen(true)} title={me.email}>
              {person ? <Avatar person={person} size={32} /> : <FontAwesomeIcon icon={faUser} />}
              <span className="sr-only">{t('team.account.title')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="admin__main team__main container container--wide">
        {error && <div className="alert alert--error">{error}</div>}
        <Routes>
          <Route index element={<Navigate to="/interne/taches" replace />} />
          <Route path="taches" element={<TasksPage />} />
          <Route path="achats" element={<PurchasesPage />} />
          <Route path="idees" element={<IdeasPage />} />
          <Route path="calendrier" element={<CalendarPage />} />
          <Route path="equipe" element={<PeopleRoute onSelfChanged={refreshMe} onPersonChanged={setPerson} />} />
          <Route path="*" element={<Navigate to="/interne" replace />} />
        </Routes>
      </main>

      <nav className="team__nav team__nav--bottom">{nav}</nav>

      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} me={me} person={person} signOut={signOut} />
    </div>
  );
}

export default function TeamApp() {
  const { t, i18n } = useTranslation();
  const { session, me, token, signOut, refreshMe } = useAuthSession();
  const [landing, setLanding] = useState(authLanding.type);

  useEffect(() => {
    i18n.changeLanguage(detectLang());
  }, [i18n]);

  if (session === undefined) return <p className="state">{t('common.loading')}</p>;
  if (!session) return <Login title={t('team.title')} resetRedirect={`${window.location.origin}/interne`} />;
  if (landing)
    return (
      <ChoosePassword
        type={landing}
        email={session.user.email}
        onDone={() => {
          authLanding.done();
          setLanding(null);
        }}
      />
    );
  if (!me) return <p className="state">{t('common.loading')}</p>;

  if (!me.team)
    return (
      <div className="login">
        <div className="panel" style={{ textAlign: 'center' }}>
          <p>{t('team.notMember')}</p>
          <p className="muted" style={{ marginTop: 8 }}>{me.email}</p>
          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 20 }} onClick={signOut}>
            {t('admin.signOut')}
          </button>
        </div>
      </div>
    );

  return (
    <TeamProvider token={token} me={me}>
      <Shell me={me} token={token} signOut={signOut} refreshMe={refreshMe} />
    </TeamProvider>
  );
}
