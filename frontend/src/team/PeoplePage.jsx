import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEnvelope, faPen, faPlus, faUserMinus } from '@fortawesome/free-solid-svg-icons';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { LoadState } from '../components/Blocks';
import { Avatar, ColorPicker, PERSON_COLORS, Sheet, errorText } from './ui';

function PersonRow({ person, me, onEdit }) {
  const { t } = useTranslation();
  const isMe = person.id === me.team.personId;
  const canEdit = !person.user_id || isMe || me.team.role === 'manager';
  return (
    <li className="person">
      <Avatar person={person} />
      <div className="person__main">
        <strong className="person__name">
          {person.name}
          {isMe && <span className="muted"> · {t('team.people.you')}</span>}
        </strong>
        {person.email && <span className="person__email muted">{person.email}</span>}
      </div>
      <div className="person__tags">
        {person.member?.role === 'manager' && <span className="badge">{t('team.roles.manager')}</span>}
        {!person.active && <span className="tag">{t('team.people.inactive')}</span>}
      </div>
      {canEdit && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEdit(person)} title={t('team.people.edit')}>
          <FontAwesomeIcon icon={faPen} />
          <span className="sr-only">{t('team.people.edit')}</span>
        </button>
      )}
    </li>
  );
}

function PersonForm({ person, me, token, onSaved, onClose }) {
  const { t } = useTranslation();
  const isMember = Boolean(person?.member);
  const isManager = me.team.role === 'manager';
  const [form, setForm] = useState({
    name: person?.name ?? '',
    email: person?.email ?? '',
    color: person?.color ?? PERSON_COLORS[Math.floor(Math.random() * PERSON_COLORS.length)],
    active: person?.active ?? true,
    role: person?.member?.role ?? 'member',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const body = { name: form.name, color: form.color };
      if (!isMember) Object.assign(body, { email: form.email.trim() || null, active: form.active });
      if (person) await api.team.updatePerson(token, person.id, body);
      else await api.team.addPerson(token, body);
      if (isMember && isManager && form.role !== person.member.role) await api.team.setRole(token, person.user_id, form.role);
    });
  };

  const remove = () => {
    if (!window.confirm(t('team.people.confirmRemove', { name: person.name }))) return;
    run(() => api.team.removeMember(token, person.user_id));
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="person-name">{t('team.people.name')}</label>
        <input id="person-name" className="input" required maxLength={80} value={form.name} onChange={set('name')} />
      </div>
      <div className="field">
        <label htmlFor="person-email">{t('team.people.email')}</label>
        <input id="person-email" type="email" className="input" maxLength={254} value={form.email} onChange={set('email')} disabled={isMember} />
        <span className="field-hint">{isMember ? t('team.people.memberEmailHint') : t('team.people.emailHint')}</span>
      </div>
      <ColorPicker label={t('team.people.color')} value={form.color} onChange={set('color')} />
      {isMember && isManager && (
        <div className="field">
          <label htmlFor="person-role">{t('team.people.role')}</label>
          <select id="person-role" className="input" value={form.role} onChange={set('role')}>
            <option value="member">{t('team.roles.member')}</option>
            <option value="manager">{t('team.roles.manager')}</option>
          </select>
        </div>
      )}
      {person && !isMember && (
        <label className="check">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
          {t('team.people.activeLabel')}
        </label>
      )}
      {error && <div className="alert alert--error">{error}</div>}
      <div className="btn-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {t('admin.save')}
        </button>
        {isMember && isManager && (
          <button type="button" className="btn btn--danger" onClick={remove} disabled={busy}>
            <FontAwesomeIcon icon={faUserMinus} />
            {t('team.people.remove')}
          </button>
        )}
      </div>
    </form>
  );
}

function InviteForm({ token, onSaved, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: '', email: '', role: 'member' });
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.team.addMember(token, form);
      setResult({ ...res, email: form.email });
      onSaved();
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  }

  if (result)
    return (
      <div className="form">
        <div className="alert alert--success">
          {t(result.invited ? 'team.invite.sent' : 'team.invite.linked', { email: result.email })}
        </div>
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t('team.close')}
        </button>
      </div>
    );

  return (
    <form className="form" onSubmit={submit}>
      <p className="muted">{t('team.invite.lead')}</p>
      <div className="field">
        <label htmlFor="invite-name">{t('team.people.name')}</label>
        <input id="invite-name" className="input" required maxLength={80} value={form.name} onChange={set('name')} />
      </div>
      <div className="field">
        <label htmlFor="invite-email">{t('team.people.email')}</label>
        <input id="invite-email" type="email" className="input" required maxLength={254} value={form.email} onChange={set('email')} />
      </div>
      <div className="field">
        <label htmlFor="invite-role">{t('team.people.role')}</label>
        <select id="invite-role" className="input" value={form.role} onChange={set('role')}>
          <option value="member">{t('team.roles.member')}</option>
          <option value="manager">{t('team.roles.manager')}</option>
        </select>
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      <button type="submit" className="btn btn--primary" disabled={busy}>
        <FontAwesomeIcon icon={faEnvelope} />
        {t('team.invite.submit')}
      </button>
    </form>
  );
}

export default function PeoplePage({ token, me, onSelfChanged, onPersonChanged, onPeopleChanged = () => {} }) {
  const { t } = useTranslation();
  const state = useApi((signal) => api.team.people(token, { signal }), [token]);
  // { mode: 'add' | 'edit' | 'invite', person? }
  const [sheet, setSheet] = useState(null);
  const isManager = me.team.role === 'manager';

  const people = state.data ?? [];
  const members = people.filter((p) => p.member);
  const others = people.filter((p) => !p.member && p.active);
  const inactive = people.filter((p) => !p.member && !p.active);

  function saved() {
    state.retry();
    onPeopleChanged();
    // Editing yourself can change the avatar in the bar or your own role.
    if (sheet?.person?.id === me.team.personId) {
      onSelfChanged();
      api.team.me(token).then((d) => onPersonChanged(d.person)).catch(() => {});
    }
  }

  const titles = { add: t('team.people.add'), edit: t('team.people.edit'), invite: t('team.invite.title') };

  return (
    <>
      <div className="admin__head">
        <div>
          <h1 className="headline">{t('team.people.title')}</h1>
          <p className="muted">{t('team.people.lead')}</p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSheet({ mode: 'add' })}>
            <FontAwesomeIcon icon={faPlus} />
            {t('team.people.add')}
          </button>
          {isManager && (
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setSheet({ mode: 'invite' })}>
              <FontAwesomeIcon icon={faEnvelope} />
              {t('team.invite.title')}
            </button>
          )}
        </div>
      </div>

      <LoadState {...state}>
        <section className="team-section">
          <h2 className="team-section__title">
            {t('team.people.members')} <span className="muted">{members.length}</span>
          </h2>
          <ul className="list people">
            {members.map((p) => (
              <PersonRow key={p.id} person={p} me={me} onEdit={(person) => setSheet({ mode: 'edit', person })} />
            ))}
          </ul>
        </section>

        <section className="team-section">
          <h2 className="team-section__title">
            {t('team.people.others')} <span className="muted">{others.length}</span>
          </h2>
          <p className="muted team-section__lead">{t('team.people.othersLead')}</p>
          {others.length === 0 ? (
            <p className="team-empty">{t('admin.empty')}</p>
          ) : (
            <ul className="list people">
              {others.map((p) => (
                <PersonRow key={p.id} person={p} me={me} onEdit={(person) => setSheet({ mode: 'edit', person })} />
              ))}
            </ul>
          )}
        </section>

        {inactive.length > 0 && (
          <details className="team-section">
            <summary className="team-section__title">
              {t('team.people.inactiveList')} <span className="muted">{inactive.length}</span>
            </summary>
            <ul className="list people">
              {inactive.map((p) => (
                <PersonRow key={p.id} person={p} me={me} onEdit={(person) => setSheet({ mode: 'edit', person })} />
              ))}
            </ul>
          </details>
        )}
      </LoadState>

      <Sheet open={Boolean(sheet)} title={sheet ? titles[sheet.mode] : ''} onClose={() => setSheet(null)}>
        {sheet?.mode === 'invite' ? (
          <InviteForm token={token} onSaved={saved} onClose={() => setSheet(null)} />
        ) : (
          sheet && (
            <PersonForm
              key={sheet.person?.id ?? 'new'}
              person={sheet.person}
              me={me}
              token={token}
              onSaved={saved}
              onClose={() => setSheet(null)}
            />
          )
        )}
      </Sheet>
    </>
  );
}
