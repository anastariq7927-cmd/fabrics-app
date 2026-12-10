import { useEffect } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { detectLang } from '../i18n';
import { useAuthSession } from '../hooks/useAuthSession';
import Login from '../components/Login';
import NewsAdmin from './NewsAdmin';
import MessagesAdmin from './MessagesAdmin';
import FabricationQueue from './FabricationQueue';
import FabricationInspect from './FabricationInspect';

export default function AdminApp() {
  const { t, i18n } = useTranslation();
  const { session, me, signOut } = useAuthSession();

  useEffect(() => {
    i18n.changeLanguage(detectLang());
  }, [i18n]);

  if (session === undefined) return <p className="state">{t('common.loading')}</p>;
  if (!session) return <Login title={t('admin.title')} />;
  if (!me) return <p className="state">{t('common.loading')}</p>;

  if (!me.isAdmin)
    return (
      <div className="login">
        <div className="panel" style={{ textAlign: 'center' }}>
          <p>{t('admin.notAdmin')}</p>
          <p className="muted" style={{ marginTop: 8 }}>{me.email}</p>
          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 20 }} onClick={signOut}>
            {t('admin.signOut')}
          </button>
        </div>
      </div>
    );

  const token = session.access_token;

  return (
    <div className="admin">
      <header className="admin__bar">
        <div className="container container--wide">
          <Link to="/" className="nav__brand">
            <img src="/img/emblem.png" alt="" />
            Admin
          </Link>
          <nav className="tabs">
            {/* Absolute paths: relative links under the /admin/* splat resolve against the current URL. */}
            <NavLink to="/admin/news">{t('admin.news')}</NavLink>
            <NavLink to="/admin/messages">{t('admin.messages')}</NavLink>
            <NavLink to="/admin/fabrication">{t('fab.admin.title')}</NavLink>
          </nav>
          <button type="button" className="btn btn--ghost btn--sm" onClick={signOut} title={me.email}>
            <FontAwesomeIcon icon={faArrowRightFromBracket} />
            <span className="sr-only">{t('admin.signOut')}</span>
          </button>
        </div>
      </header>
      <main className="admin__main container container--wide">
        <Routes>
          <Route index element={<Navigate to="/admin/news" replace />} />
          <Route path="news" element={<NewsAdmin token={token} />} />
          <Route path="messages" element={<MessagesAdmin token={token} />} />
          <Route path="fabrication" element={<FabricationQueue token={token} />} />
          <Route path="fabrication/:id" element={<FabricationInspect token={token} />} />
        </Routes>
      </main>
    </div>
  );
}
