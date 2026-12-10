// Kanban: tasks, their people in charge and labels, checklist, comments and history.
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, validate, HttpError } from '@fabrics/shared';
import { check, dbError } from './context.js';

export const tasksRouter = Router();

export const TASK_STATUSES = ['todo', 'doing', 'review', 'done'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const BOARD_FIELDS = `id, title, status, position, priority, start_date, due_date, archived, created_at, updated_at, completed_at,
  assignees:team_task_assignees(person_id), labels:team_task_labels(label_id),
  checklist:team_task_checklist(done), comments:team_task_comments(count)`;

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const taskFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES),
  start_date: date.nullable(),
  due_date: date.nullable(),
  assignees: z.array(uuid).max(30),
  labels: z.array(uuid).max(20),
};

const datesInOrder = (b) => !b.start_date || !b.due_date || b.due_date >= b.start_date;

// The board answers with flat ids and counts, which is all a card needs.
function toCard(row) {
  const { assignees, labels, checklist, comments, ...task } = row;
  return {
    ...task,
    assignees: assignees.map((a) => a.person_id),
    labels: labels.map((l) => l.label_id),
    checklist_total: checklist.length,
    checklist_done: checklist.filter((c) => c.done).length,
    comment_count: comments[0]?.count ?? 0,
  };
}

async function setLinks(db, table, column, taskId, ids) {
  const { error: delError } = await db.from(table).delete().eq('task_id', taskId);
  if (delError) throw dbError(delError);
  if (ids.length === 0) return;
  const { error } = await db.from(table).insert([...new Set(ids)].map((id) => ({ task_id: taskId, [column]: id })));
  if (error) throw dbError(error);
}

async function logEvent(db, taskId, type, data = {}) {
  const { error } = await db.from('team_task_events').insert({ task_id: taskId, type, data });
  if (error) throw dbError(error);
}

async function loadCard(db, id) {
  return toCard(check(await db.from('team_tasks').select(BOARD_FIELDS).eq('id', id).maybeSingle(), 'Task not found'));
}

// Next free position at the bottom of a column.
async function bottomOf(db, status) {
  const { data, error } = await db
    .from('team_tasks')
    .select('position')
    .eq('status', status)
    .eq('archived', false)
    .order('position', { ascending: false })
    .limit(1);
  if (error) throw dbError(error);
  return (data[0]?.position ?? 0) + 1024;
}

// ---------- Labels ----------

tasksRouter.get(
  '/labels',
  asyncHandler(async (req, res) => {
    res.json(check(await req.db.from('team_labels').select('id, name, color').order('name')));
  }),
);

const labelBody = z.object({ name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) });

tasksRouter.post(
  '/labels',
  validate(labelBody),
  asyncHandler(async (req, res) => {
    res.status(201).json(check(await req.db.from('team_labels').insert(req.body).select('id, name, color').single()));
  }),
);

tasksRouter.patch(
  '/labels/:id',
  validate(labelBody.partial()),
  asyncHandler(async (req, res) => {
    res.json(check(await req.db.from('team_labels').update(req.body).eq('id', req.params.id).select('id, name, color').maybeSingle()));
  }),
);

tasksRouter.delete(
  '/labels/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('team_labels').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Label not found');
    res.status(204).end();
  }),
);

// ---------- Tasks ----------

tasksRouter.get(
  '/tasks',
  asyncHandler(async (req, res) => {
    const archived = req.query.archived === 'true';
    let query = req.db.from('team_tasks').select(BOARD_FIELDS).eq('archived', archived);
    query = archived ? query.order('updated_at', { ascending: false }).limit(200) : query.order('position');
    res.json(check(await query).map(toCard));
  }),
);

tasksRouter.get(
  '/tasks/:id',
  asyncHandler(async (req, res) => {
    const card = await loadCard(req.db, req.params.id);
    const [full, checklist, comments, events, purchases] = await Promise.all([
      req.db.from('team_tasks').select('description, created_by').eq('id', card.id).single(),
      req.db.from('team_task_checklist').select('id, text, done, position').eq('task_id', card.id).order('position'),
      req.db.from('team_task_comments').select('id, body, author_id, created_at').eq('task_id', card.id).order('created_at'),
      req.db.from('team_task_events').select('id, type, data, actor_id, created_at').eq('task_id', card.id).order('created_at', { ascending: false }).limit(100),
      req.db.from('team_purchases').select('id, item, total, status').eq('task_id', card.id),
    ]);
    res.json({
      ...card,
      ...check(full),
      checklist: check(checklist),
      comments: check(comments),
      events: check(events),
      purchases: check(purchases),
    });
  }),
);

tasksRouter.post(
  '/tasks',
  validate(
    z
      .object(taskFields)
      .partial()
      .required({ title: true })
      .refine(datesInOrder, { message: 'due_date before start_date', path: ['due_date'] }),
  ),
  asyncHandler(async (req, res) => {
    const { assignees = [], labels = [], ...fields } = req.body;
    fields.status ??= 'todo';
    fields.position = await bottomOf(req.db, fields.status);
    const created = check(await req.db.from('team_tasks').insert(fields).select('id').single());
    await setLinks(req.db, 'team_task_assignees', 'person_id', created.id, assignees);
    await setLinks(req.db, 'team_task_labels', 'label_id', created.id, labels);
    await logEvent(req.db, created.id, 'created', { status: fields.status });
    res.status(201).json(await loadCard(req.db, created.id));
  }),
);

tasksRouter.patch(
  '/tasks/:id',
  validate(
    z
      .object({ ...taskFields, archived: z.boolean() })
      .partial()
      .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
  ),
  asyncHandler(async (req, res) => {
    const before = await loadCard(req.db, req.params.id);
    const { assignees, labels, ...fields } = req.body;
    if (!datesInOrder({ start_date: before.start_date, due_date: before.due_date, ...fields }))
      throw new HttpError(400, 'Invalid request', { due_date: ['due_date before start_date'] });
    // Moving by edit (status field) lands at the bottom of the new column.
    if (fields.status && fields.status !== before.status) fields.position = await bottomOf(req.db, fields.status);

    if (Object.keys(fields).length > 0) check(await req.db.from('team_tasks').update(fields).eq('id', before.id).select('id').single());
    if (assignees) await setLinks(req.db, 'team_task_assignees', 'person_id', before.id, assignees);
    if (labels) await setLinks(req.db, 'team_task_labels', 'label_id', before.id, labels);

    if (fields.status && fields.status !== before.status) await logEvent(req.db, before.id, 'moved', { from: before.status, to: fields.status });
    if ('archived' in fields && fields.archived !== before.archived) await logEvent(req.db, before.id, fields.archived ? 'archived' : 'restored');
    const changed = [
      ...Object.keys(fields).filter((k) => !['status', 'position', 'archived'].includes(k) && fields[k] !== before[k]),
      ...(assignees ? ['assignees'] : []),
      ...(labels ? ['labels'] : []),
    ];
    if (changed.length > 0) await logEvent(req.db, before.id, 'updated', { fields: changed });
    res.json(await loadCard(req.db, before.id));
  }),
);

// Drag and drop: the client sends the column and the position it computed between its neighbours.
tasksRouter.post(
  '/tasks/:id/move',
  validate(z.object({ status: z.enum(TASK_STATUSES), position: z.number().finite() })),
  asyncHandler(async (req, res) => {
    const before = check(await req.db.from('team_tasks').select('id, status').eq('id', req.params.id).maybeSingle(), 'Task not found');
    check(await req.db.from('team_tasks').update(req.body).eq('id', before.id).select('id').single());
    if (req.body.status !== before.status) await logEvent(req.db, before.id, 'moved', { from: before.status, to: req.body.status });
    res.json(await loadCard(req.db, before.id));
  }),
);

tasksRouter.delete(
  '/tasks/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('team_tasks').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Task not found');
    res.status(204).end();
  }),
);

// ---------- Checklist ----------

tasksRouter.post(
  '/tasks/:id/checklist',
  validate(z.object({ text: z.string().trim().min(1).max(300) })),
  asyncHandler(async (req, res) => {
    const { data: last } = await req.db
      .from('team_task_checklist')
      .select('position')
      .eq('task_id', req.params.id)
      .order('position', { ascending: false })
      .limit(1);
    const item = check(
      await req.db
        .from('team_task_checklist')
        .insert({ task_id: req.params.id, text: req.body.text, position: (last?.[0]?.position ?? 0) + 1024 })
        .select('id, text, done, position')
        .single(),
    );
    res.status(201).json(item);
  }),
);

tasksRouter.patch(
  '/checklist/:id',
  validate(z.object({ text: z.string().trim().min(1).max(300), done: z.boolean() }).partial()),
  asyncHandler(async (req, res) => {
    res.json(
      check(await req.db.from('team_task_checklist').update(req.body).eq('id', req.params.id).select('id, text, done, position').maybeSingle()),
    );
  }),
);

tasksRouter.delete(
  '/checklist/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('team_task_checklist').delete().eq('id', req.params.id).select('id').maybeSingle());
    res.status(204).end();
  }),
);

// ---------- Comments ----------

tasksRouter.post(
  '/tasks/:id/comments',
  validate(z.object({ body: z.string().trim().min(1).max(4000) })),
  asyncHandler(async (req, res) => {
    const comment = check(
      await req.db
        .from('team_task_comments')
        .insert({ task_id: req.params.id, body: req.body.body })
        .select('id, body, author_id, created_at')
        .single(),
    );
    res.status(201).json(comment);
  }),
);

tasksRouter.delete(
  '/comments/:id',
  asyncHandler(async (req, res) => {
    // RLS only lets the author delete; anyone else gets "not found".
    check(await req.db.from('team_task_comments').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Comment not found');
    res.status(204).end();
  }),
);
