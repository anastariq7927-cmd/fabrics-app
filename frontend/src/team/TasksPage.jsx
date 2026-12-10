import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBoxArchive,
  faBoxOpen,
  faCalendarDay,
  faCircleExclamation,
  faComment,
  faListCheck,
  faPlus,
  faTags,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import { api } from '../api/client';
import { useTeam } from './TeamContext';
import { NewTaskForm, TaskDetail, TASK_STATUSES, PRIORITIES } from './TaskSheet';
import { AvatarStack, LabelChip, PERSON_COLORS, Sheet, errorText, formatDate, isOverdue } from './ui';

// Card shape the board needs, from a full task (detail view) or a card from the API.
function toCard(task) {
  if (!Array.isArray(task.checklist)) return task;
  const { checklist, comments, events, purchases, description, created_by, ...card } = task;
  return {
    ...card,
    checklist_total: checklist.length,
    checklist_done: checklist.filter((c) => c.done).length,
    comment_count: comments.length,
  };
}

// Position between two neighbours; columns are sparse (steps of 1024) so midpoints rarely run out.
function positionBetween(prev, next) {
  if (prev == null && next == null) return 1024;
  if (prev == null) return next - 1024;
  if (next == null) return prev + 1024;
  return (prev + next) / 2;
}

function TaskCard({ task, onOpen, dragging = false }) {
  const { t, i18n } = useTranslation();
  const { personById, labelById } = useTeam();
  const overdue = isOverdue(task);
  return (
    <article className={`task-card task-card--${task.priority} ${dragging ? 'is-dragging' : ''}`}>
      <button type="button" className="task-card__open" onClick={() => onOpen?.(task.id)}>
        {task.labels.length > 0 && (
          <span className="task-card__labels">
            {task.labels.map((id) => labelById[id] && <LabelChip key={id} label={labelById[id]} />)}
          </span>
        )}
        <span className="task-card__title">{task.title}</span>
        <span className="task-card__meta">
          {task.priority !== 'medium' && <span className={`prio prio--${task.priority}`}>{t(`team.tasks.priorities.${task.priority}`)}</span>}
          {task.due_date && (
            <span className={`task-card__due ${overdue ? 'is-overdue' : ''}`}>
              <FontAwesomeIcon icon={overdue ? faCircleExclamation : faCalendarDay} />
              {formatDate(task.due_date, i18n.language)}
            </span>
          )}
          {task.checklist_total > 0 && (
            <span className={task.checklist_done === task.checklist_total ? 'is-complete' : ''}>
              <FontAwesomeIcon icon={faListCheck} />
              {task.checklist_done}/{task.checklist_total}
            </span>
          )}
          {task.comment_count > 0 && (
            <span>
              <FontAwesomeIcon icon={faComment} />
              {task.comment_count}
            </span>
          )}
          <AvatarStack ids={task.assignees} personById={personById} />
        </span>
      </button>
    </article>
  );
}

function SortableCard({ task, onOpen }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <li
      ref={setNodeRef}
      className={`board__item ${isDragging ? 'is-placeholder' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
    >
      <TaskCard task={task} onOpen={onOpen} />
    </li>
  );
}

function Column({ status, ids, taskById, onOpen, onAdd, onArchiveDone }) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section className={`board__col board__col--${status} ${isOver ? 'is-over' : ''}`} aria-label={t(`team.tasks.status.${status}`)}>
      <header className="board__head">
        <h2>
          {t(`team.tasks.status.${status}`)} <span className="muted">{ids.length}</span>
        </h2>
        <div className="board__head-actions">
          {status === 'done' && ids.length > 0 && (
            <button type="button" className="icon-btn" onClick={onArchiveDone} title={t('team.tasks.archiveDone')}>
              <FontAwesomeIcon icon={faBoxArchive} />
              <span className="sr-only">{t('team.tasks.archiveDone')}</span>
            </button>
          )}
          <button type="button" className="icon-btn" onClick={() => onAdd(status)} title={t('team.tasks.new')}>
            <FontAwesomeIcon icon={faPlus} />
            <span className="sr-only">{t('team.tasks.new')}</span>
          </button>
        </div>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="board__list">
          {ids.map((id) => taskById[id] && <SortableCard key={id} task={taskById[id]} onOpen={onOpen} />)}
          {ids.length === 0 && <li className="board__empty">{t('team.tasks.dropHere')}</li>}
        </ul>
      </SortableContext>
    </section>
  );
}

function LabelsManager() {
  const { t } = useTranslation();
  const { token, labels, reloadLabels } = useTeam();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PERSON_COLORS[5]);
  const [error, setError] = useState(null);

  const run = (promise) =>
    promise.then(
      () => {
        setError(null);
        reloadLabels();
      },
      (err) => setError(errorText(t, err)),
    );

  return (
    <div className="form">
      <ul className="label-admin">
        {labels.map((l) => (
          <li key={l.id}>
            <input
              type="color"
              className="color-input"
              value={l.color}
              onChange={(e) => run(api.team.updateLabel(token, l.id, { color: e.target.value }))}
              aria-label={t('team.people.color')}
            />
            <input
              className="input"
              defaultValue={l.name}
              maxLength={40}
              onBlur={(e) => e.target.value.trim() && e.target.value !== l.name && run(api.team.updateLabel(token, l.id, { name: e.target.value.trim() }))}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => window.confirm(t('team.labels.confirmDelete', { name: l.name })) && run(api.team.deleteLabel(token, l.id))}
              title={t('admin.delete')}
            >
              <FontAwesomeIcon icon={faTrash} />
              <span className="sr-only">{t('admin.delete')}</span>
            </button>
          </li>
        ))}
      </ul>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          run(api.team.addLabel(token, { name: name.trim(), color }));
          setName('');
        }}
      >
        <input type="color" className="color-input" value={color} onChange={(e) => setColor(e.target.value)} aria-label={t('team.people.color')} />
        <input className="input" maxLength={40} placeholder={t('team.labels.name')} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn btn--primary btn--sm" disabled={!name.trim()}>
          <FontAwesomeIcon icon={faPlus} />
          <span className="sr-only">{t('team.labels.create')}</span>
        </button>
      </form>
      {error && <div className="alert alert--error">{error}</div>}
    </div>
  );
}

function ArchivedList({ onOpen }) {
  const { t, i18n } = useTranslation();
  const { token, personById } = useTeam();
  const [tasks, setTasks] = useState(null);
  const load = useCallback(() => api.team.tasks(token, true).then(setTasks).catch(() => setTasks([])), [token]);
  useEffect(() => {
    load();
  }, [load]);
  if (!tasks) return <p className="state">{t('common.loading')}</p>;
  if (tasks.length === 0) return <p className="team-empty">{t('team.tasks.noArchived')}</p>;
  return (
    <ul className="list archived">
      {tasks.map((task) => (
        <li key={task.id} className="list__item">
          <button type="button" className="archived__open" onClick={() => onOpen(task.id)}>
            <strong>{task.title}</strong>
            <span className="muted">
              {t(`team.tasks.status.${task.status}`)} · {formatDate(task.updated_at, i18n.language)}
            </span>
          </button>
          <AvatarStack ids={task.assignees} personById={personById} />
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => api.team.updateTask(token, task.id, { archived: false }).then(load)}
            title={t('team.tasks.restore')}
          >
            <FontAwesomeIcon icon={faBoxOpen} />
            <span className="sr-only">{t('team.tasks.restore')}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const NO_FILTERS = { q: '', person: '', label: '', priority: '', overdue: false };

export default function TasksPage() {
  const { t } = useTranslation();
  const { token, assignable, labels, myPersonId } = useTeam();
  const [params, setParams] = useSearchParams();
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [view, setView] = useState('board');
  const [creating, setCreating] = useState(null); // status of the column, or null
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [items, setItems] = useState(null); // { status: [ids] } while dragging
  const openId = params.get('task');

  const load = useCallback(
    () =>
      api.team
        .tasks(token)
        .then((data) => {
          setTasks(data);
          setError(null);
        })
        .catch((err) => setError(errorText(t, err))),
    [token, t],
  );

  useEffect(() => {
    load();
    // Other members move cards too: refresh when coming back to the tab.
    const onFocus = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, [load]);

  const taskById = useMemo(() => Object.fromEntries((tasks ?? []).map((task) => [task.id, task])), [tasks]);

  const visible = useCallback(
    (task) => {
      const q = filters.q.trim().toLowerCase();
      if (q && !task.title.toLowerCase().includes(q)) return false;
      if (filters.person && !task.assignees.includes(filters.person === 'me' ? myPersonId : filters.person)) return false;
      if (filters.label && !task.labels.includes(filters.label)) return false;
      if (filters.priority && task.priority !== filters.priority) return false;
      if (filters.overdue && !isOverdue(task)) return false;
      return true;
    },
    [filters, myPersonId],
  );

  const columns = useMemo(() => {
    const cols = Object.fromEntries(TASK_STATUSES.map((s) => [s, []]));
    for (const task of [...(tasks ?? [])].sort((a, b) => a.position - b.position)) if (visible(task)) cols[task.status].push(task.id);
    return cols;
  }, [tasks, visible]);

  const board = items ?? columns;
  const overdueCount = (tasks ?? []).filter(isOverdue).length;
  const filtered = Object.entries(filters).some(([k, v]) => v !== NO_FILTERS[k]);

  // ---------- Drag and drop ----------
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On phones a long press starts the drag, so a normal swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const findColumn = (id, cols = board) => (id in cols ? id : Object.keys(cols).find((s) => cols[s].includes(id)));

  function onDragStart({ active }) {
    setActiveId(active.id);
    setItems(columns);
  }

  function onDragOver({ active, over }) {
    if (!over) return;
    setItems((prev) => {
      const from = findColumn(active.id, prev);
      const to = findColumn(over.id, prev);
      if (!from || !to || from === to) return prev;
      const target = [...prev[to]];
      const overIndex = target.indexOf(over.id);
      target.splice(overIndex >= 0 ? overIndex : target.length, 0, active.id);
      return { ...prev, [from]: prev[from].filter((id) => id !== active.id), [to]: target };
    });
  }

  function onDragEnd({ active, over }) {
    const cols = items;
    setActiveId(null);
    setItems(null);
    if (!over || !cols) return;
    const status = findColumn(active.id, cols);
    let list = cols[status];
    if (findColumn(over.id, cols) === status) {
      const from = list.indexOf(active.id);
      const to = list.indexOf(over.id);
      if (to >= 0 && from !== to) list = arrayMove(list, from, to);
    }
    const index = list.indexOf(active.id);
    const position = positionBetween(taskById[list[index - 1]]?.position, taskById[list[index + 1]]?.position);
    const task = taskById[active.id];
    if (!task || (task.status === status && task.position === position)) return;

    setTasks((prev) => prev.map((x) => (x.id === task.id ? { ...x, status, position } : x)));
    api.team
      .moveTask(token, task.id, status, position)
      .then((card) => setTasks((prev) => prev.map((x) => (x.id === card.id ? card : x))))
      .catch((err) => {
        setError(errorText(t, err));
        load();
      });
  }

  // ---------- Sheets ----------
  const open = (id) => setParams((p) => ({ ...Object.fromEntries(p), task: id }));
  const close = () =>
    setParams((p) => {
      const next = Object.fromEntries(p);
      delete next.task;
      return next;
    });

  const replaceCard = (task) => {
    const card = toCard(task);
    setTasks((prev) => {
      if (!prev) return prev;
      if (card.archived) return prev.filter((x) => x.id !== card.id);
      return prev.some((x) => x.id === card.id) ? prev.map((x) => (x.id === card.id ? card : x)) : [...prev, card];
    });
  };

  async function archiveDone() {
    const done = (tasks ?? []).filter((task) => task.status === 'done');
    if (!window.confirm(t('team.tasks.confirmArchiveDone', { count: done.length }))) return;
    await Promise.all(done.map((task) => api.team.updateTask(token, task.id, { archived: true }))).catch((err) => setError(errorText(t, err)));
    load();
  }

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <>
      <div className="admin__head">
        <div>
          <h1 className="headline">{t('team.tasks.pageTitle')}</h1>
          {overdueCount > 0 && (
            <button type="button" className="overdue-pill" onClick={() => setFilters({ ...NO_FILTERS, overdue: true })}>
              <FontAwesomeIcon icon={faCircleExclamation} />
              {t('team.tasks.overdueCount', { count: overdueCount })}
            </button>
          )}
        </div>
        <div className="btn-row">
          <div className="tabs" role="group">
            <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>
              {t('team.tasks.board')}
            </button>
            <button type="button" aria-pressed={view === 'archived'} onClick={() => setView('archived')}>
              {t('team.tasks.archived')}
            </button>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLabelsOpen(true)}>
            <FontAwesomeIcon icon={faTags} />
            {t('team.labels.title')}
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setCreating('todo')}>
            <FontAwesomeIcon icon={faPlus} />
            {t('team.tasks.new')}
          </button>
        </div>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      {view === 'archived' ? (
        <ArchivedList onOpen={open} />
      ) : (
        <>
          <div className="filters">
            <input type="search" className="input" placeholder={t('team.tasks.search')} value={filters.q} onChange={setFilter('q')} />
            <select className="input" value={filters.person} onChange={setFilter('person')} aria-label={t('team.tasks.assignees')}>
              <option value="">{t('team.tasks.everyone')}</option>
              <option value="me">{t('team.tasks.mine')}</option>
              {assignable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select className="input" value={filters.label} onChange={setFilter('label')} aria-label={t('team.tasks.labels')}>
              <option value="">{t('team.tasks.allLabels')}</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <select className="input" value={filters.priority} onChange={setFilter('priority')} aria-label={t('team.tasks.priority')}>
              <option value="">{t('team.tasks.allPriorities')}</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t(`team.tasks.priorities.${p}`)}
                </option>
              ))}
            </select>
            <label className="check filters__check">
              <input type="checkbox" checked={filters.overdue} onChange={setFilter('overdue')} />
              {t('team.tasks.overdueOnly')}
            </label>
            {filtered && (
              <button type="button" className="link-button" onClick={() => setFilters(NO_FILTERS)}>
                {t('team.tasks.clearFilters')}
              </button>
            )}
          </div>

          {!tasks ? (
            <p className="state">{t('common.loading')}</p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragEnd={onDragEnd}
              onDragCancel={() => {
                setActiveId(null);
                setItems(null);
              }}
            >
              <div className="board">
                {TASK_STATUSES.map((status) => (
                  <Column
                    key={status}
                    status={status}
                    ids={board[status]}
                    taskById={taskById}
                    onOpen={open}
                    onAdd={setCreating}
                    onArchiveDone={archiveDone}
                  />
                ))}
              </div>
              <DragOverlay>{activeId && taskById[activeId] ? <TaskCard task={taskById[activeId]} dragging /> : null}</DragOverlay>
            </DndContext>
          )}
        </>
      )}

      <Sheet open={Boolean(creating)} title={t('team.tasks.new')} onClose={() => setCreating(null)} wide>
        {creating && (
          <NewTaskForm
            key={creating}
            status={creating}
            onManageLabels={() => setLabelsOpen(true)}
            onCreated={(card) => {
              replaceCard(card);
              setCreating(null);
            }}
          />
        )}
      </Sheet>

      <Sheet open={Boolean(openId)} title={t('team.tasks.detail')} onClose={close} wide>
        {openId && (
          <TaskDetail
            id={openId}
            onChanged={replaceCard}
            onManageLabels={() => setLabelsOpen(true)}
            onDeleted={(id) => {
              setTasks((prev) => prev.filter((x) => x.id !== id));
              close();
            }}
          />
        )}
      </Sheet>

      <Sheet open={labelsOpen} title={t('team.labels.title')} onClose={() => setLabelsOpen(false)}>
        {labelsOpen && <LabelsManager />}
      </Sheet>
    </>
  );
}
