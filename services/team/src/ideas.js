// "Things we want to do": ideas with one vote per member, which managers can turn into tasks.
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, validate, HttpError } from '@fabrics/shared';
import { check, dbError, requireManager } from './context.js';

export const ideasRouter = Router();

const STATUSES = ['open', 'approved', 'dropped', 'task'];
const FIELDS = 'id, title, description, author_id, status, task_id, created_at, updated_at, votes:team_idea_votes(person_id)';

function toIdea(row, personId) {
  const { votes, ...idea } = row;
  const voters = votes.map((v) => v.person_id);
  return { ...idea, voters, vote_count: voters.length, voted: voters.includes(personId) };
}

async function loadIdea(req, id) {
  return toIdea(check(await req.db.from('team_ideas').select(FIELDS).eq('id', id).maybeSingle(), 'Idea not found'), req.member.personId);
}

ideasRouter.get(
  '/ideas',
  asyncHandler(async (req, res) => {
    let query = req.db.from('team_ideas').select(FIELDS).order('created_at', { ascending: false }).limit(500);
    if (STATUSES.includes(req.query.status)) query = query.eq('status', req.query.status);
    res.json(check(await query).map((row) => toIdea(row, req.member.personId)));
  }),
);

const ideaFields = { title: z.string().trim().min(1).max(200), description: z.string().max(5000) };

ideasRouter.post(
  '/ideas',
  validate(z.object(ideaFields).partial().required({ title: true })),
  asyncHandler(async (req, res) => {
    const row = check(await req.db.from('team_ideas').insert(req.body).select('id').single());
    res.status(201).json(await loadIdea(req, row.id));
  }),
);

ideasRouter.patch(
  '/ideas/:id',
  validate(
    z
      .object({ ...ideaFields, status: z.enum(['open', 'approved', 'dropped']) })
      .partial()
      .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
  ),
  asyncHandler(async (req, res) => {
    if ('status' in req.body && req.member.role !== 'manager') throw new HttpError(403, 'Managers only', { code: 'manager_only' });
    // RLS lets authors and managers edit; anyone else updates nothing and gets "not found".
    check(await req.db.from('team_ideas').update(req.body).eq('id', req.params.id).select('id').maybeSingle(), 'Idea not found');
    res.json(await loadIdea(req, req.params.id));
  }),
);

ideasRouter.delete(
  '/ideas/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('team_ideas').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Idea not found');
    res.status(204).end();
  }),
);

// Toggles the caller's vote.
ideasRouter.post(
  '/ideas/:id/vote',
  asyncHandler(async (req, res) => {
    const idea = await loadIdea(req, req.params.id);
    const { error } = idea.voted
      ? await req.db.from('team_idea_votes').delete().eq('idea_id', idea.id).eq('person_id', req.member.personId)
      : await req.db.from('team_idea_votes').insert({ idea_id: idea.id });
    if (error) throw dbError(error);
    res.json(await loadIdea(req, idea.id));
  }),
);

// Creates a card in "To do" with the idea's text and links both.
ideasRouter.post(
  '/ideas/:id/to-task',
  requireManager,
  asyncHandler(async (req, res) => {
    const idea = await loadIdea(req, req.params.id);
    if (idea.task_id) throw new HttpError(409, 'Already a task', { code: 'already_task' });

    const { data: last } = await req.db
      .from('team_tasks')
      .select('position')
      .eq('status', 'todo')
      .eq('archived', false)
      .order('position', { ascending: false })
      .limit(1);
    const task = check(
      await req.db
        .from('team_tasks')
        .insert({ title: idea.title, description: idea.description, status: 'todo', position: (last?.[0]?.position ?? 0) + 1024 })
        .select('id')
        .single(),
    );
    const { error } = await req.db.from('team_task_events').insert({ task_id: task.id, type: 'created', data: { status: 'todo', idea_id: idea.id } });
    if (error) throw dbError(error);
    check(await req.db.from('team_ideas').update({ status: 'task', task_id: task.id }).eq('id', idea.id).select('id').single());
    res.status(201).json(await loadIdea(req, idea.id));
  }),
);
