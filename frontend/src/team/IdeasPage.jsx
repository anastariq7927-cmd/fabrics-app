import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faCheck, faPen, faPlus, faRotateLeft, faThumbsUp, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons';
import { faThumbsUp as faThumbsUpOutline } from '@fortawesome/free-regular-svg-icons';
import { api } from '../api/client';
import { useTeam } from './TeamContext';
import { Avatar, AvatarStack, Sheet, errorText, formatDate } from './ui';

const STATUSES = ['open', 'approved', 'task', 'dropped'];

function IdeaForm({ idea, onDone }) {
  const { t } = useTranslation();
  const { token } = useTeam();
  const [form, setForm] = useState({ title: idea?.title ?? '', description: idea?.description ?? '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { title: form.title.trim(), description: form.description };
      await (idea ? api.team.updateIdea(token, idea.id, body) : api.team.addIdea(token, body));
      onDone();
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="idea-title">{t('team.ideas.ideaTitle')}</label>
        <input id="idea-title" className="input" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="idea-description">{t('team.ideas.description')}</label>
        <textarea id="idea-description" className="input" rows={5} maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <span className="field-hint">{t('team.ideas.descriptionHint')}</span>
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      <button type="submit" className="btn btn--primary" disabled={busy}>
        {idea ? t('admin.save') : t('team.ideas.submit')}
      </button>
    </form>
  );
}

function IdeaCard({ idea, onVote, onStatus, onToTask, onEdit, onDelete }) {
  const { t, i18n } = useTranslation();
  const { personById, isManager, myPersonId } = useTeam();
  const author = personById[idea.author_id];
  const isAuthor = idea.author_id === myPersonId;
  const closed = idea.status === 'task' || idea.status === 'dropped';

  return (
    <li className={`idea idea--${idea.status}`}>
      <button
        type="button"
        className={`vote ${idea.voted ? 'is-voted' : ''}`}
        onClick={() => onVote(idea)}
        disabled={closed}
        aria-pressed={idea.voted}
        title={idea.voted ? t('team.ideas.unvote') : t('team.ideas.vote')}
      >
        <FontAwesomeIcon icon={idea.voted ? faThumbsUp : faThumbsUpOutline} />
        <span>{idea.vote_count}</span>
      </button>
      <div className="idea__main">
        <div className="purchase__top">
          <span className={`status status--idea-${idea.status}`}>{t(`team.ideas.status.${idea.status}`)}</span>
        </div>
        <strong className="idea__title">{idea.title}</strong>
        {idea.description && <p className="idea__text">{idea.description}</p>}
        <span className="purchase__who muted">
          {author && <Avatar person={author} size={20} />}
          {t('team.ideas.by', { name: author?.name ?? '—', date: formatDate(idea.created_at, i18n.language) })}
          {idea.voters.length > 0 && <AvatarStack ids={idea.voters} personById={personById} max={5} size={20} />}
        </span>
        <div className="idea__actions">
          {idea.status === 'task' && idea.task_id && (
            <Link className="btn btn--ghost btn--sm" to={`/interne/taches?task=${idea.task_id}`}>
              {t('team.ideas.openTask')}
              <FontAwesomeIcon icon={faArrowRight} />
            </Link>
          )}
          {isManager && !closed && (
            <button type="button" className="btn btn--primary btn--sm" onClick={() => onToTask(idea)}>
              <FontAwesomeIcon icon={faArrowRight} />
              {t('team.ideas.toTask')}
            </button>
          )}
          {isManager && idea.status === 'open' && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onStatus(idea, 'approved')}>
              <FontAwesomeIcon icon={faCheck} />
              {t('team.ideas.approve')}
            </button>
          )}
          {isManager && !closed && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onStatus(idea, 'dropped')}>
              <FontAwesomeIcon icon={faXmark} />
              {t('team.ideas.drop')}
            </button>
          )}
          {isManager && ['approved', 'dropped'].includes(idea.status) && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onStatus(idea, 'open')}>
              <FontAwesomeIcon icon={faRotateLeft} />
              {t('team.ideas.reopen')}
            </button>
          )}
          {(isManager || isAuthor) && !closed && (
            <button type="button" className="icon-btn" onClick={() => onEdit(idea)} title={t('admin.edit')}>
              <FontAwesomeIcon icon={faPen} />
              <span className="sr-only">{t('admin.edit')}</span>
            </button>
          )}
          {(isManager || (isAuthor && idea.status === 'open')) && (
            <button type="button" className="icon-btn" onClick={() => onDelete(idea)} title={t('admin.delete')}>
              <FontAwesomeIcon icon={faTrash} />
              <span className="sr-only">{t('admin.delete')}</span>
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

export default function IdeasPage() {
  const { t } = useTranslation();
  const { token } = useTeam();
  const [ideas, setIdeas] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('open');
  const [sort, setSort] = useState('votes');
  const [sheet, setSheet] = useState(null); // { idea? }

  const load = useCallback(
    () =>
      api.team
        .ideas(token)
        .then((data) => {
          setIdeas(data);
          setError(null);
        })
        .catch((err) => setError(errorText(t, err))),
    [token, t],
  );

  useEffect(() => {
    load();
  }, [load]);

  const replace = (idea) => setIdeas((prev) => prev.map((x) => (x.id === idea.id ? idea : x)));
  const fail = (err) => setError(errorText(t, err));

  const shown = (ideas ?? [])
    .filter((i) => !status || i.status === status)
    .sort((a, b) => (sort === 'votes' ? b.vote_count - a.vote_count : 0) || b.created_at.localeCompare(a.created_at));
  const count = (s) => (ideas ?? []).filter((i) => i.status === s).length;

  return (
    <>
      <div className="admin__head">
        <div>
          <h1 className="headline">{t('team.ideas.title')}</h1>
          <p className="muted">{t('team.ideas.lead')}</p>
        </div>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => setSheet({})}>
          <FontAwesomeIcon icon={faPlus} />
          {t('team.ideas.new')}
        </button>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      <div className="filters">
        <div className="tabs tabs--scroll" role="group">
          {STATUSES.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {t(`team.ideas.status.${s}`)} <span className="muted">{count(s)}</span>
            </button>
          ))}
          <button type="button" aria-pressed={status === ''} onClick={() => setStatus('')}>
            {t('team.ideas.all')}
          </button>
        </div>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('team.ideas.sort')}>
          <option value="votes">{t('team.ideas.byVotes')}</option>
          <option value="recent">{t('team.ideas.byRecent')}</option>
        </select>
      </div>

      {!ideas ? (
        <p className="state">{t('common.loading')}</p>
      ) : shown.length === 0 ? (
        <p className="team-empty">{t('team.ideas.empty')}</p>
      ) : (
        <ul className="list ideas">
          {shown.map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              onVote={(i) => api.team.voteIdea(token, i.id).then(replace, fail)}
              onStatus={(i, next) => api.team.updateIdea(token, i.id, { status: next }).then(replace, fail)}
              onToTask={(i) => window.confirm(t('team.ideas.confirmToTask', { title: i.title })) && api.team.ideaToTask(token, i.id).then(replace, fail)}
              onEdit={(i) => setSheet({ idea: i })}
              onDelete={(i) => window.confirm(t('team.ideas.confirmDelete', { title: i.title })) && api.team.deleteIdea(token, i.id).then(load, fail)}
            />
          ))}
        </ul>
      )}

      <Sheet open={Boolean(sheet)} title={sheet?.idea ? t('team.ideas.edit') : t('team.ideas.new')} onClose={() => setSheet(null)}>
        {sheet && (
          <IdeaForm
            key={sheet.idea?.id ?? 'new'}
            idea={sheet.idea}
            onDone={() => {
              setSheet(null);
              load();
            }}
          />
        )}
      </Sheet>
    </>
  );
}
