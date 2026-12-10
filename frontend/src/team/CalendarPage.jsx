import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight, faListCheck, faLocationDot, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { api } from '../api/client';
import { useTeam } from './TeamContext';
import { AvatarStack, PeoplePicker, Sheet, errorText, isOverdue, isoDate, parseDate } from './ui';

const KINDS = ['meeting', 'fair', 'delivery', 'other'];
const DAY = 86_400_000;

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// Weeks start on Monday.
const startOfWeek = (d) => addDays(d, -((d.getDay() + 6) % 7));
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
const timeOf = (iso) => new Date(iso).toTimeString().slice(0, 5);

function rangeFor(view, cursor) {
  if (view === 'week') {
    const start = startOfWeek(cursor);
    return { start, days: 7 };
  }
  if (view === 'agenda') {
    const start = startOfMonth(cursor);
    return { start, days: endOfMonth(cursor).getDate() };
  }
  const start = startOfWeek(startOfMonth(cursor));
  const end = addDays(startOfWeek(endOfMonth(cursor)), 6);
  return { start, days: Math.round((end - start) / DAY) + 1 };
}

// Local days (YYYY-MM-DD) an event covers.
function eventDays(event) {
  const start = new Date(event.starts_at);
  const end = event.ends_at ? new Date(event.ends_at) : start;
  const days = [];
  for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= end && days.length < 62; d = addDays(d, 1)) {
    days.push(isoDate(d));
  }
  return days;
}

function EventForm({ event, date, onDone }) {
  const { t } = useTranslation();
  const { token, assignable } = useTeam();
  const start = event ? new Date(event.starts_at) : null;
  const end = event?.ends_at ? new Date(event.ends_at) : null;
  const [form, setForm] = useState({
    title: event?.title ?? '',
    kind: event?.kind ?? 'meeting',
    all_day: event?.all_day ?? false,
    start_date: start ? isoDate(start) : date,
    start_time: start ? timeOf(event.starts_at) : '18:00',
    end_date: end ? isoDate(end) : '',
    end_time: end ? timeOf(event.ends_at) : '',
    location: event?.location ?? '',
    description: event?.description ?? '',
    people: event?.people ?? [],
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));

  // Local date + time → ISO with the browser's offset (the API stores timestamptz).
  const toIso = (d, time) => {
    const [y, m, day] = d.split('-').map(Number);
    const [h, min] = (form.all_day ? '00:00' : time || '00:00').split(':').map(Number);
    return new Date(y, m - 1, day, h, min).toISOString();
  };

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  }

  const submit = (e) => {
    e.preventDefault();
    const endDate = form.end_date || (form.end_time ? form.start_date : '');
    const body = {
      title: form.title.trim(),
      kind: form.kind,
      all_day: form.all_day,
      starts_at: toIso(form.start_date, form.start_time),
      ends_at: endDate ? toIso(endDate, form.end_time || form.start_time) : null,
      location: form.location.trim() || null,
      description: form.description,
      people: form.people,
    };
    if (body.ends_at && body.ends_at < body.starts_at) return setError(t('team.calendar.endBeforeStart'));
    run(() => (event ? api.team.updateEvent(token, event.id, body) : api.team.addEvent(token, body)));
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="event-title">{t('team.calendar.eventTitle')}</label>
        <input id="event-title" className="input" required maxLength={200} value={form.title} onChange={set('title')} />
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="event-kind">{t('team.calendar.kind')}</label>
          <select id="event-kind" className="input" value={form.kind} onChange={set('kind')}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`team.calendar.kinds.${k}`)}
              </option>
            ))}
          </select>
        </div>
        <label className="check check--field">
          <input type="checkbox" checked={form.all_day} onChange={set('all_day')} />
          {t('team.calendar.allDay')}
        </label>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="event-start">{t('team.calendar.start')}</label>
          <div className="date-time">
            <input id="event-start" type="date" className="input" required value={form.start_date} onChange={set('start_date')} />
            {!form.all_day && <input type="time" className="input" required value={form.start_time} onChange={set('start_time')} aria-label={t('team.calendar.startTime')} />}
          </div>
        </div>
        <div className="field">
          <label htmlFor="event-end">{t('team.calendar.end')}</label>
          <div className="date-time">
            <input id="event-end" type="date" className="input" min={form.start_date} value={form.end_date} onChange={set('end_date')} />
            {!form.all_day && <input type="time" className="input" value={form.end_time} onChange={set('end_time')} aria-label={t('team.calendar.endTime')} />}
          </div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="event-location">{t('team.calendar.location')}</label>
        <input id="event-location" className="input" maxLength={200} value={form.location} onChange={set('location')} />
      </div>
      <div className="field">
        <label htmlFor="event-description">{t('team.calendar.description')}</label>
        <textarea id="event-description" className="input" rows={3} maxLength={3000} value={form.description} onChange={set('description')} />
      </div>
      <PeoplePicker label={t('team.calendar.people')} people={assignable} value={form.people} onChange={set('people')} />
      {error && <div className="alert alert--error">{error}</div>}
      <div className="btn-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {event ? t('admin.save') : t('team.calendar.create')}
        </button>
        {event && (
          <button
            type="button"
            className="btn btn--ghost btn--danger-text"
            disabled={busy}
            onClick={() => window.confirm(t('team.calendar.confirmDelete', { title: event.title })) && run(() => api.team.deleteEvent(token, event.id))}
          >
            <FontAwesomeIcon icon={faTrash} />
            {t('admin.delete')}
          </button>
        )}
      </div>
    </form>
  );
}

function EventChip({ event, onOpen, lang }) {
  return (
    <button type="button" className={`cal-item cal-item--${event.kind}`} onClick={(e) => (e.stopPropagation(), onOpen(event))}>
      {!event.all_day && <time>{new Date(event.starts_at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</time>}
      <span>{event.title}</span>
    </button>
  );
}

function TaskChip({ task, onOpen }) {
  return (
    <button
      type="button"
      className={`cal-item cal-item--task ${task.status === 'done' ? 'is-done' : ''} ${isOverdue(task) ? 'is-overdue' : ''}`}
      onClick={(e) => (e.stopPropagation(), onOpen(task))}
    >
      <FontAwesomeIcon icon={faListCheck} />
      <span>{task.title}</span>
    </button>
  );
}

export default function CalendarPage() {
  const { t, i18n } = useTranslation();
  const { token, personById } = useTeam();
  const navigate = useNavigate();
  const lang = i18n.language;
  const [view, setView] = useState(() => (window.matchMedia('(max-width: 760px)').matches ? 'agenda' : 'month'));
  const [cursor, setCursor] = useState(() => new Date());
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [sheet, setSheet] = useState(null); // { event?, date? }

  const { start, days } = rangeFor(view, cursor);
  const from = isoDate(start);
  const to = isoDate(addDays(start, days - 1));

  const load = useCallback(
    () =>
      api.team
        .calendar(token, from, to)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((err) => setError(errorText(t, err))),
    [token, from, to, t],
  );

  useEffect(() => {
    load();
  }, [load]);

  const byDay = useMemo(() => {
    const map = {};
    const slot = (day) => (map[day] ??= { events: [], tasks: [] });
    for (const ev of data?.events ?? []) for (const day of eventDays(ev)) slot(day).events.push(ev);
    for (const task of data?.tasks ?? []) slot(task.due_date).tasks.push(task);
    return map;
  }, [data]);

  const step = (n) =>
    setCursor((c) => (view === 'week' ? addDays(c, 7 * n) : new Date(c.getFullYear(), c.getMonth() + n, 1)));

  const today = isoDate();
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(lang, { weekday: 'short' }));
  const title =
    view === 'week'
      ? `${start.toLocaleDateString(lang, { day: 'numeric', month: 'short' })} – ${addDays(start, 6).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : cursor.toLocaleDateString(lang, { month: 'long', year: 'numeric' }).replace(/^\p{L}/u, (c) => c.toUpperCase());

  const openEvent = (event) => setSheet({ event });
  const openTask = (task) => navigate(`/interne/taches?task=${task.id}`);
  const newEvent = (date) => setSheet({ date });

  const dayList = Array.from({ length: days }, (_, i) => isoDate(addDays(start, i)));

  return (
    <>
      <div className="admin__head">
        <div>
          <h1 className="headline">{t('team.calendar.title')}</h1>
          <p className="muted">{t('team.calendar.lead')}</p>
        </div>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => newEvent(today)}>
          <FontAwesomeIcon icon={faPlus} />
          {t('team.calendar.new')}
        </button>
      </div>

      <div className="cal-toolbar">
        <div className="cal-nav">
          <button type="button" className="icon-btn" onClick={() => step(-1)} title={t('team.calendar.previous')}>
            <FontAwesomeIcon icon={faChevronLeft} />
            <span className="sr-only">{t('team.calendar.previous')}</span>
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCursor(new Date())}>
            {t('team.calendar.today')}
          </button>
          <button type="button" className="icon-btn" onClick={() => step(1)} title={t('team.calendar.next')}>
            <FontAwesomeIcon icon={faChevronRight} />
            <span className="sr-only">{t('team.calendar.next')}</span>
          </button>
          <h2 className="cal-title">{title}</h2>
        </div>
        <div className="tabs" role="group">
          {['month', 'week', 'agenda'].map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
              {t(`team.calendar.views.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      {view === 'agenda' ? (
        <ol className="agenda">
          {dayList.filter((d) => byDay[d]).length === 0 && <li className="team-empty">{t('team.calendar.empty')}</li>}
          {dayList
            .filter((d) => byDay[d])
            .map((d) => (
              <li key={d} className={`agenda__day ${d === today ? 'is-today' : ''}`}>
                <h3 className="agenda__date">{parseDate(d).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
                <ul className="agenda__items">
                  {byDay[d].events.map((ev) => (
                    <li key={ev.id}>
                      <button type="button" className={`agenda__event cal-item--${ev.kind}`} onClick={() => openEvent(ev)}>
                        <span className="agenda__time">
                          {ev.all_day ? t('team.calendar.allDay') : new Date(ev.starts_at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="agenda__body">
                          <strong>{ev.title}</strong>
                          <span className="muted">
                            {t(`team.calendar.kinds.${ev.kind}`)}
                            {ev.location && (
                              <>
                                {' · '}
                                <FontAwesomeIcon icon={faLocationDot} /> {ev.location}
                              </>
                            )}
                          </span>
                        </span>
                        <AvatarStack ids={ev.people} personById={personById} size={22} />
                      </button>
                    </li>
                  ))}
                  {byDay[d].tasks.map((task) => (
                    <li key={task.id}>
                      <button type="button" className={`agenda__event cal-item--task ${isOverdue(task) ? 'is-overdue' : ''}`} onClick={() => openTask(task)}>
                        <span className="agenda__time">
                          <FontAwesomeIcon icon={faListCheck} />
                        </span>
                        <span className="agenda__body">
                          <strong>{task.title}</strong>
                          <span className="muted">
                            {t('team.calendar.taskDue')} · {t(`team.tasks.status.${task.status}`)}
                          </span>
                        </span>
                        <AvatarStack ids={task.assignees} personById={personById} size={22} />
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
        </ol>
      ) : (
        <div className={`cal cal--${view}`}>
          {weekdays.map((w) => (
            <div key={w} className="cal__weekday">
              {w}
            </div>
          ))}
          {dayList.map((d) => {
            const date = parseDate(d);
            const items = byDay[d];
            const outside = view === 'month' && date.getMonth() !== cursor.getMonth();
            const max = view === 'month' ? 3 : 50;
            const all = [...(items?.events ?? []).map((e) => ['e', e]), ...(items?.tasks ?? []).map((x) => ['t', x])];
            return (
              <div
                key={d}
                className={`cal__day ${outside ? 'is-outside' : ''} ${d === today ? 'is-today' : ''}`}
                onClick={() => newEvent(d)}
                onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && newEvent(d)}
                role="button"
                tabIndex={0}
                aria-label={date.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })}
              >
                <span className="cal__num">{date.getDate()}</span>
                <div className="cal__items">
                  {all.slice(0, max).map(([type, item]) =>
                    type === 'e' ? <EventChip key={`e${item.id}`} event={item} onOpen={openEvent} lang={lang} /> : <TaskChip key={`t${item.id}`} task={item} onOpen={openTask} />,
                  )}
                  {all.length > max && (
                    <button
                      type="button"
                      className="cal__more"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor(date);
                        setView('week');
                      }}
                    >
                      {t('team.calendar.more', { count: all.length - max })}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="cal-legend">
        {KINDS.map((k) => (
          <span key={k} className={`cal-legend__item cal-item--${k}`}>
            {t(`team.calendar.kinds.${k}`)}
          </span>
        ))}
        <span className="cal-legend__item cal-item--task">{t('team.calendar.taskDue')}</span>
      </div>

      <Sheet open={Boolean(sheet)} title={sheet?.event ? t('team.calendar.edit') : t('team.calendar.new')} onClose={() => setSheet(null)} wide>
        {sheet && (
          <EventForm
            key={sheet.event?.id ?? sheet.date}
            event={sheet.event}
            date={sheet.date ?? today}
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
