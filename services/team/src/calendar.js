// Shared calendar: the team's events plus the due dates of the kanban's open tasks.
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, validate, HttpError } from '@fabrics/shared';
import { check, dbError } from './context.js';

export const calendarRouter = Router();

const KINDS = ['meeting', 'fair', 'delivery', 'other'];
const EVENT_FIELDS = 'id, title, description, kind, starts_at, ends_at, all_day, location, created_by, people:team_event_people(person_id)';

const toEvent = ({ people, ...event }) => ({ ...event, people: people.map((p) => p.person_id) });

// One range per request (a month grid is at most 6 weeks).
const rangeQuery = z
  .object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
  .refine((q) => q.to >= q.from && (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 62, 'Range too long');

calendarRouter.get(
  '/calendar',
  validate(rangeQuery, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to } = req.validated;
    // Events overlapping [from, to]: started before the range ends and not finished before it starts.
    // The day bounds are widened by a day each side so time zones never hide an event at the edge.
    const start = new Date(Date.parse(from) - 86_400_000).toISOString();
    const end = new Date(Date.parse(to) + 2 * 86_400_000).toISOString();
    const [events, tasks] = await Promise.all([
      req.db.from('team_events').select(EVENT_FIELDS).lt('starts_at', end).or(`ends_at.gte."${start}",and(ends_at.is.null,starts_at.gte."${start}")`).order('starts_at'),
      req.db
        .from('team_tasks')
        .select('id, title, status, priority, due_date, assignees:team_task_assignees(person_id)')
        .eq('archived', false)
        .gte('due_date', from)
        .lte('due_date', to)
        .order('due_date'),
    ]);
    res.json({
      events: check(events).map(toEvent),
      tasks: check(tasks).map(({ assignees, ...t }) => ({ ...t, assignees: assignees.map((a) => a.person_id) })),
    });
  }),
);

const eventFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().max(3000),
  kind: z.enum(KINDS),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }).nullable(),
  all_day: z.boolean(),
  location: z.string().trim().max(200).nullable(),
  people: z.array(z.string().uuid()).max(50),
};
const endsAfterStart = (b) => !b.ends_at || !b.starts_at || Date.parse(b.ends_at) >= Date.parse(b.starts_at);

async function setPeople(db, eventId, ids) {
  const { error: delError } = await db.from('team_event_people').delete().eq('event_id', eventId);
  if (delError) throw dbError(delError);
  if (ids.length === 0) return;
  const { error } = await db.from('team_event_people').insert([...new Set(ids)].map((person_id) => ({ event_id: eventId, person_id })));
  if (error) throw dbError(error);
}

async function loadEvent(db, id) {
  return toEvent(check(await db.from('team_events').select(EVENT_FIELDS).eq('id', id).maybeSingle(), 'Event not found'));
}

calendarRouter.post(
  '/events',
  validate(
    z
      .object(eventFields)
      .partial()
      .required({ title: true, starts_at: true })
      .refine(endsAfterStart, { message: 'ends_at before starts_at', path: ['ends_at'] }),
  ),
  asyncHandler(async (req, res) => {
    const { people = [], ...fields } = req.body;
    const row = check(await req.db.from('team_events').insert(fields).select('id').single());
    await setPeople(req.db, row.id, people);
    res.status(201).json(await loadEvent(req.db, row.id));
  }),
);

calendarRouter.patch(
  '/events/:id',
  validate(
    z
      .object(eventFields)
      .partial()
      .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
  ),
  asyncHandler(async (req, res) => {
    const before = await loadEvent(req.db, req.params.id);
    const { people, ...fields } = req.body;
    if (!endsAfterStart({ starts_at: before.starts_at, ends_at: before.ends_at, ...fields }))
      throw new HttpError(400, 'Invalid request', { ends_at: ['ends_at before starts_at'] });
    if (Object.keys(fields).length > 0) check(await req.db.from('team_events').update(fields).eq('id', before.id).select('id').single());
    if (people) await setPeople(req.db, before.id, people);
    res.json(await loadEvent(req.db, before.id));
  }),
);

calendarRouter.delete(
  '/events/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('team_events').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Event not found');
    res.status(204).end();
  }),
);
