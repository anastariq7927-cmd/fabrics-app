import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBoxArchive, faBoxOpen, faPaperPlane, faPlus, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons';
import { api } from '../api/client';
import { useTeam } from './TeamContext';
import { Avatar, PeoplePicker, errorText, formatDateTime, formatMoney } from './ui';

export const TASK_STATUSES = ['todo', 'doing', 'review', 'done'];
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const EDITABLE = ['title', 'description', 'status', 'priority', 'start_date', 'due_date', 'assignees', 'labels'];

function emptyTask(status) {
  return { title: '', description: '', status, priority: 'medium', start_date: '', due_date: '', assignees: [], labels: [] };
}

function LabelPicker({ value, onChange, onManage }) {
  const { t } = useTranslation();
  const { labels } = useTeam();
  const toggle = (id) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="field">
      <span className="field__label">{t('team.tasks.labels')}</span>
      <div className="chips">
        {labels.map((l) => (
          <button key={l.id} type="button" className="chip chip--label" style={{ '--label': l.color }} aria-pressed={value.includes(l.id)} onClick={() => toggle(l.id)}>
            {l.name}
          </button>
        ))}
        <button type="button" className="chip chip--ghost" onClick={onManage}>
          {labels.length === 0 ? t('team.labels.create') : t('team.labels.manage')}
        </button>
      </div>
    </div>
  );
}

// The editable fields of a task, shared by "new task" and the task detail.
function TaskFields({ form, setForm, onManageLabels }) {
  const { t } = useTranslation();
  const { assignable } = useTeam();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));
  return (
    <>
      <div className="field">
        <label htmlFor="task-title">{t('team.tasks.title')}</label>
        <input id="task-title" className="input" required maxLength={200} value={form.title} onChange={set('title')} />
      </div>
      <div className="field">
        <label htmlFor="task-description">{t('team.tasks.description')}</label>
        <textarea id="task-description" className="input" rows={4} maxLength={5000} value={form.description} onChange={set('description')} />
      </div>
      <div className="field">
        <span className="field__label">{t('team.tasks.moveTo')}</span>
        <div className="segmented" role="radiogroup">
          {TASK_STATUSES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={form.status === s} onClick={() => setForm((f) => ({ ...f, status: s }))}>
              {t(`team.tasks.status.${s}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="form-row form-row--3">
        <div className="field">
          <label htmlFor="task-priority">{t('team.tasks.priority')}</label>
          <select id="task-priority" className="input" value={form.priority} onChange={set('priority')}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t(`team.tasks.priorities.${p}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="task-start">{t('team.tasks.start')}</label>
          <input id="task-start" type="date" className="input" value={form.start_date} onChange={set('start_date')} />
        </div>
        <div className="field">
          <label htmlFor="task-due">{t('team.tasks.due')}</label>
          <input id="task-due" type="date" className="input" min={form.start_date || undefined} value={form.due_date} onChange={set('due_date')} />
        </div>
      </div>
      <PeoplePicker label={t('team.tasks.assignees')} people={assignable} value={form.assignees} onChange={set('assignees')} />
      <LabelPicker value={form.labels} onChange={set('labels')} onManage={onManageLabels} />
    </>
  );
}

const toBody = (form) => ({
  ...Object.fromEntries(EDITABLE.map((k) => [k, form[k]])),
  title: form.title.trim(),
  start_date: form.start_date || null,
  due_date: form.due_date || null,
});

export function NewTaskForm({ status, onCreated, onManageLabels }) {
  const { t } = useTranslation();
  const { token } = useTeam();
  const [form, setForm] = useState(() => emptyTask(status));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.team.addTask(token, toBody(form)));
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <TaskFields form={form} setForm={setForm} onManageLabels={onManageLabels} />
      {error && <div className="alert alert--error">{error}</div>}
      <button type="submit" className="btn btn--primary" disabled={busy}>
        <FontAwesomeIcon icon={faPlus} />
        {t('team.tasks.create')}
      </button>
    </form>
  );
}

function Checklist({ task, onChange }) {
  const { t } = useTranslation();
  const { token } = useTeam();
  const [text, setText] = useState('');
  const done = task.checklist.filter((c) => c.done).length;

  const run = (promise) => promise.then(onChange).catch(onChange);
  const add = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    run(api.team.addChecklist(token, task.id, text.trim()));
    setText('');
  };

  return (
    <section className="detail-block">
      <h3 className="detail-block__title">
        {t('team.tasks.checklist')}
        {task.checklist.length > 0 && <span className="muted"> {done}/{task.checklist.length}</span>}
      </h3>
      {task.checklist.length > 0 && (
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${(done / task.checklist.length) * 100}%` }} />
        </div>
      )}
      <ul className="checklist">
        {task.checklist.map((item) => (
          <li key={item.id}>
            <label className="check">
              <input type="checkbox" checked={item.done} onChange={(e) => run(api.team.updateChecklist(token, item.id, { done: e.target.checked }))} />
              <span className={item.done ? 'is-done' : ''}>{item.text}</span>
            </label>
            <button type="button" className="icon-btn" onClick={() => run(api.team.deleteChecklist(token, item.id))} title={t('admin.delete')}>
              <FontAwesomeIcon icon={faXmark} />
              <span className="sr-only">{t('admin.delete')}</span>
            </button>
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={add}>
        <input className="input" maxLength={300} placeholder={t('team.tasks.addItem')} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn--ghost btn--sm" disabled={!text.trim()}>
          <FontAwesomeIcon icon={faPlus} />
          <span className="sr-only">{t('team.tasks.addItem')}</span>
        </button>
      </form>
    </section>
  );
}

function Comments({ task, onChange }) {
  const { t, i18n } = useTranslation();
  const { token, personById, myPersonId } = useTeam();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  async function add(e) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    await api.team.addComment(token, task.id, body.trim()).catch(() => {});
    setBody('');
    setBusy(false);
    onChange();
  }

  return (
    <section className="detail-block">
      <h3 className="detail-block__title">{t('team.tasks.comments')}</h3>
      <ul className="comments">
        {task.comments.map((c) => {
          const author = personById[c.author_id];
          return (
            <li key={c.id}>
              {author && <Avatar person={author} size={28} />}
              <div className="comments__body">
                <div className="comments__meta">
                  <strong>{author?.name ?? '—'}</strong> · {formatDateTime(c.created_at, i18n.language)}
                  {c.author_id === myPersonId && (
                    <button type="button" className="icon-btn" onClick={() => api.team.deleteComment(token, c.id).then(onChange, onChange)} title={t('admin.delete')}>
                      <FontAwesomeIcon icon={faTrash} />
                      <span className="sr-only">{t('admin.delete')}</span>
                    </button>
                  )}
                </div>
                <p>{c.body}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <form className="inline-form" onSubmit={add}>
        <textarea className="input" rows={2} maxLength={4000} placeholder={t('team.tasks.addComment')} value={body} onChange={(e) => setBody(e.target.value)} />
        <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !body.trim()}>
          <FontAwesomeIcon icon={faPaperPlane} />
          <span className="sr-only">{t('team.tasks.send')}</span>
        </button>
      </form>
    </section>
  );
}

function History({ events }) {
  const { t, i18n } = useTranslation();
  const { personById } = useTeam();
  if (events.length === 0) return null;
  const describe = (ev) => {
    const name = personById[ev.actor_id]?.name ?? '—';
    if (ev.type === 'moved')
      return t('team.tasks.history.moved', { name, from: t(`team.tasks.status.${ev.data.from}`), to: t(`team.tasks.status.${ev.data.to}`) });
    if (ev.type === 'updated')
      return t('team.tasks.history.updated', { name, fields: (ev.data.fields ?? []).map((f) => t(`team.tasks.fields.${f}`)).join(', ') });
    return t(`team.tasks.history.${ev.type}`, { name });
  };
  return (
    <details className="detail-block">
      <summary className="detail-block__title">{t('team.tasks.historyTitle')}</summary>
      <ul className="history">
        {events.map((ev) => (
          <li key={ev.id}>
            <span>{describe(ev)}</span>
            <time className="muted">{formatDateTime(ev.created_at, i18n.language)}</time>
          </li>
        ))}
      </ul>
    </details>
  );
}

// Full view of a task: edit fields, checklist, comments, history. Changes to the card are
// reported with onChanged(card) so the board updates without a reload.
export function TaskDetail({ id, onChanged, onDeleted, onManageLabels }) {
  const { t, i18n } = useTranslation();
  const { token } = useTeam();
  const [task, setTask] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.team
      .task(token, id)
      .then((data) => {
        setTask(data);
        setForm((f) => f ?? { ...data, start_date: data.start_date ?? '', due_date: data.due_date ?? '' });
        onChanged(data);
      })
      .catch((err) => setError(errorText(t, err)));

  useEffect(() => {
    setTask(null);
    setForm(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.team.updateTask(token, id, toBody(form));
      setNotice(t('team.saved'));
      await load();
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(archived) {
    await api.team.updateTask(token, id, { archived }).catch((err) => setError(errorText(t, err)));
    load();
  }

  async function remove() {
    if (!window.confirm(t('team.tasks.confirmDelete'))) return;
    try {
      await api.team.deleteTask(token, id);
      onDeleted(id);
    } catch (err) {
      setError(errorText(t, err));
    }
  }

  if (!task || !form) return error ? <div className="alert alert--error">{error}</div> : <p className="muted">{t('common.loading')}</p>;

  return (
    <div className="task-detail">
      {task.archived && <div className="alert">{t('team.tasks.archivedNotice')}</div>}
      <form className="form" onSubmit={save}>
        <TaskFields form={form} setForm={setForm} onManageLabels={onManageLabels} />
        {error && <div className="alert alert--error">{error}</div>}
        {notice && <div className="alert alert--success">{notice}</div>}
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {t('admin.save')}
        </button>
      </form>

      <Checklist task={task} onChange={load} />
      <Comments task={task} onChange={load} />

      {task.purchases.length > 0 && (
        <section className="detail-block">
          <h3 className="detail-block__title">{t('team.tasks.purchases')}</h3>
          <ul className="history">
            {task.purchases.map((p) => (
              <li key={p.id}>
                <Link to="/interne/achats">{p.item}</Link>
                <span className="muted">
                  {formatMoney(p.total, i18n.language)} · {t(`team.purchases.status.${p.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <History events={task.events} />

      <div className="btn-row detail-actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setArchived(!task.archived)}>
          <FontAwesomeIcon icon={task.archived ? faBoxOpen : faBoxArchive} />
          {task.archived ? t('team.tasks.restore') : t('team.tasks.archive')}
        </button>
        <button type="button" className="btn btn--ghost btn--sm btn--danger-text" onClick={remove}>
          <FontAwesomeIcon icon={faTrash} />
          {t('admin.delete')}
        </button>
      </div>
    </div>
  );
}
