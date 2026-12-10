// People (anyone who can be put in charge of something) and members (people with a login to /interne).
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, validate, HttpError, supabasePublic, supabaseService } from '@fabrics/shared';
import { check, dbError, requireManager } from './context.js';

export const peopleRouter = Router();

const PERSON_FIELDS = 'id, user_id, name, email, color, active, created_at, member:team_members(role, created_at)';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(254);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const name = z.string().trim().min(1).max(80);

peopleRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    const person = check(
      await req.db.from('team_people').select(PERSON_FIELDS).eq('id', req.member.personId).maybeSingle(),
      'Person not found',
    );
    res.json({ ...req.member, person });
  }),
);

peopleRouter.get(
  '/people',
  asyncHandler(async (req, res) => {
    res.json(check(await req.db.from('team_people').select(PERSON_FIELDS).order('name')));
  }),
);

// Someone without a login, so tasks and purchases can still name them.
peopleRouter.post(
  '/people',
  validate(z.object({ name, email: email.nullish(), color: color.optional() })),
  asyncHandler(async (req, res) => {
    const person = check(await req.db.from('team_people').insert(req.body).select(PERSON_FIELDS).single());
    res.status(201).json(person);
  }),
);

peopleRouter.patch(
  '/people/:id',
  validate(
    z
      .object({ name, email: email.nullish(), color, active: z.boolean() })
      .partial()
      .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
  ),
  asyncHandler(async (req, res) => {
    const current = check(await req.db.from('team_people').select(PERSON_FIELDS).eq('id', req.params.id).maybeSingle());
    // A member's own card is theirs (and the managers') to edit.
    if (current.user_id && current.id !== req.member.personId && req.member.role !== 'manager')
      throw new HttpError(403, 'Only managers edit other members', { code: 'manager_only' });
    // A member's email is their login; it is changed in their account, not here.
    if (current.member && 'email' in req.body && req.body.email !== current.email)
      throw new HttpError(400, 'A member email is their login', { code: 'member_email' });
    if (current.member && req.body.active === false)
      throw new HttpError(400, 'Remove the member instead', { code: 'is_member' });

    const person = check(await req.db.from('team_people').update(req.body).eq('id', current.id).select(PERSON_FIELDS).single());
    res.json(person);
  }),
);

async function findAuthUser(address) {
  const admin = supabaseService().auth.admin;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((u) => u.email?.toLowerCase() === address);
    if (user || data.users.length < 1000) return user ?? null;
  }
}

// Adds a member by email: links the existing account, or has Supabase send an invitation.
peopleRouter.post(
  '/members',
  requireManager,
  validate(z.object({ email, name, role: z.enum(['member', 'manager']).default('member') })),
  asyncHandler(async (req, res) => {
    // This route reaches the auth admin API with the service role, so the caller's identity is
    // taken from their token here instead of trusting the gateway headers alone.
    const { data: caller, error: callerError } = await supabasePublic().auth.getUser(req.token);
    if (callerError || !caller.user) throw new HttpError(401, 'Invalid or expired session');
    const { data: callerMember } = await req.db.from('team_members').select('role').eq('user_id', caller.user.id).maybeSingle();
    if (callerMember?.role !== 'manager') throw new HttpError(403, 'Managers only', { code: 'manager_only' });

    const { email: address, name: displayName, role } = req.body;
    let user = await findAuthUser(address);
    let invited = false;
    if (!user) {
      const redirectTo = `${(process.env.PUBLIC_SITE_URL ?? 'http://localhost:5173').replace(/\/$/, '')}/interne`;
      const { data, error } = await supabaseService().auth.admin.inviteUserByEmail(address, {
        redirectTo,
        data: { name: displayName },
      });
      if (error) throw new HttpError(502, 'Invitation failed', { code: 'invite_failed', message: error.message });
      user = data.user;
      invited = true;
    }

    const { data: existing } = await req.db.from('team_members').select('user_id').eq('user_id', user.id).maybeSingle();
    if (existing) throw new HttpError(409, 'Already a member', { code: 'already_member' });

    // Reuse the person card when they were already listed (as a former member or by name + email).
    const byUser = await req.db.from('team_people').select('id, user_id').eq('user_id', user.id).maybeSingle();
    if (byUser.error) throw dbError(byUser.error);
    let found = byUser.data;
    if (!found) {
      const byEmail = await req.db.from('team_people').select('id, user_id').eq('email', address).maybeSingle();
      if (byEmail.error) throw dbError(byEmail.error);
      if (byEmail.data?.user_id && byEmail.data.user_id !== user.id)
        throw new HttpError(409, 'Email used by another member', { code: 'duplicate' });
      found = byEmail.data;
    }

    const fields = { user_id: user.id, name: displayName, email: address, active: true };
    const person = found
      ? check(await req.db.from('team_people').update(fields).eq('id', found.id).select('id').single())
      : check(await req.db.from('team_people').insert(fields).select('id').single());

    check(await req.db.from('team_members').insert({ user_id: user.id, person_id: person.id, role }).select('user_id').single());
    const full = check(await req.db.from('team_people').select(PERSON_FIELDS).eq('id', person.id).single());
    res.status(201).json({ person: full, invited });
  }),
);

peopleRouter.patch(
  '/members/:userId',
  requireManager,
  validate(z.object({ role: z.enum(['member', 'manager']) })),
  asyncHandler(async (req, res) => {
    const member = check(
      await req.db.from('team_members').update({ role: req.body.role }).eq('user_id', req.params.userId).select('user_id, role').maybeSingle(),
      'Member not found',
    );
    res.json(member);
  }),
);

// The person card stays (inactive) so past tasks and purchases keep their name.
peopleRouter.delete(
  '/members/:userId',
  requireManager,
  asyncHandler(async (req, res) => {
    const member = check(
      await req.db.from('team_members').delete().eq('user_id', req.params.userId).select('person_id').maybeSingle(),
      'Member not found',
    );
    const { error } = await req.db.from('team_people').update({ active: false }).eq('id', member.person_id);
    if (error) throw dbError(error);
    res.status(204).end();
  }),
);
