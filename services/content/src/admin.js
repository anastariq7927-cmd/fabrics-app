// Admin routes. The gateway has already checked the user is an admin; queries still run
// as that user so RLS (private.is_admin()) is the final guard.
import { Router } from 'express';
import { z } from 'zod';
import {
  asyncHandler,
  validate,
  supabaseAsUser,
  bearerToken,
  HttpError,
  FAB_BUCKET,
  escapeLike,
  logAccess,
} from '@fabrics/shared';

export const adminRouter = Router();

adminRouter.use((req, res, next) => {
  const token = bearerToken(req);
  if (!token) return next(new HttpError(401, 'Unauthorized'));
  req.db = supabaseAsUser(token);
  req.actor = req.headers['x-admin-email'] || null;
  res.set('Cache-Control', 'no-store');
  next();
});

const localized = z.object({ fr: z.string().min(1), en: z.string().default(''), pt: z.string().default('') });

const newsSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase-with-dashes'),
  published_at: z.string().date(),
  source: z.enum(['fabrics', 'linkedin', 'press']),
  title: localized,
  summary: localized,
  external_url: z.string().url().nullable().optional(),
  image_url: z.string().nullable().optional(),
  is_published: z.boolean().default(true),
});

function check({ data, error }, notFound = 'Not found') {
  if (error) throw error.code === '23505' ? new HttpError(409, 'Slug already exists') : error;
  if (data === null) throw new HttpError(404, notFound);
  return data;
}

adminRouter.get(
  '/news',
  asyncHandler(async (req, res) => {
    res.json(check(await req.db.from('news').select('*').order('published_at', { ascending: false })));
  }),
);

adminRouter.post(
  '/news',
  validate(newsSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(check(await req.db.from('news').insert(req.body).select().single()));
  }),
);

adminRouter.patch(
  '/news/:id',
  validate(newsSchema.partial()),
  asyncHandler(async (req, res) => {
    res.json(check(await req.db.from('news').update(req.body).eq('id', req.params.id).select().maybeSingle()));
  }),
);

adminRouter.delete(
  '/news/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('news').delete().eq('id', req.params.id).select('id').maybeSingle());
    res.status(204).end();
  }),
);

adminRouter.get(
  '/messages',
  asyncHandler(async (req, res) => {
    let query = req.db.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(200);
    if (['new', 'read', 'archived'].includes(req.query.status)) query = query.eq('status', req.query.status);
    res.json(check(await query));
  }),
);

adminRouter.patch(
  '/messages/:id',
  validate(z.object({ status: z.enum(['new', 'read', 'archived']) })),
  asyncHandler(async (req, res) => {
    res.json(
      check(await req.db.from('contact_messages').update(req.body).eq('id', req.params.id).select().maybeSingle()),
    );
  }),
);

// Right to erasure for a single message.
adminRouter.delete(
  '/messages/:id',
  asyncHandler(async (req, res) => {
    check(await req.db.from('contact_messages').delete().eq('id', req.params.id).select('id').maybeSingle());
    await logAccess(req.db, req.actor, 'delete_message', req.params.id);
    res.status(204).end();
  }),
);

// ---------- Data subject requests (GDPR art. 15, 17, 20): everything tied to one e-mail ----------

const subjectSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

// Exact, case-insensitive match: wildcards in the address are escaped.
async function findSubject(db, email) {
  const pattern = escapeLike(email);
  const messages = await db.from('contact_messages').select('*').ilike('email', pattern).order('created_at');
  if (messages.error) throw messages.error;
  const requests = await db
    .from('fab_requests')
    .select('*, events:fab_request_events(type, message, public, actor, created_at)')
    .ilike('email', pattern)
    .order('created_at');
  if (requests.error) throw requests.error;
  return { messages: messages.data, requests: requests.data };
}

// Access / portability: a JSON export of every record about the person.
adminRouter.get(
  '/data-subject',
  validate(subjectSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { email } = req.validated;
    const found = await findSubject(req.db, email);
    await logAccess(req.db, req.actor, 'export_subject', email);
    res.json({
      email,
      exported_at: new Date().toISOString(),
      contact_messages: found.messages,
      fabrication_requests: found.requests.map(({ tracking_token: _token, staff_notes: _notes, ...r }) => r),
    });
  }),
);

// Erasure: deletes the messages, the requests (their events cascade) and the uploaded files.
adminRouter.delete(
  '/data-subject',
  validate(subjectSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { email } = req.validated;
    const { messages, requests } = await findSubject(req.db, email);

    const files = requests.map((r) => r.file_path).filter(Boolean);
    if (files.length) {
      const { error } = await req.db.storage.from(FAB_BUCKET).remove(files);
      if (error) throw error;
    }
    if (requests.length) {
      const { error } = await req.db.from('fab_requests').delete().in('id', requests.map((r) => r.id));
      if (error) throw error;
    }
    if (messages.length) {
      const { error } = await req.db.from('contact_messages').delete().in('id', messages.map((m) => m.id));
      if (error) throw error;
    }
    await logAccess(req.db, req.actor, 'erase_subject', email);
    res.json({ messages: messages.length, requests: requests.length, files: files.length });
  }),
);
