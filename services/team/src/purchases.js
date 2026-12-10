// Shopping list and budgets. Who may approve, reject or reimburse is enforced by a trigger in the
// database; the checks here only give clearer errors first.
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, validate, HttpError } from '@fabrics/shared';
import { check, requireManager } from './context.js';

export const purchasesRouter = Router();

const STATUSES = ['requested', 'approved', 'bought', 'reimbursed', 'rejected'];
// Money already promised (approved) or spent (bought, reimbursed) counts against a budget.
const COMMITTED = ['approved'];
const SPENT = ['bought', 'reimbursed'];

const FIELDS =
  'id, item, quantity, unit_price, total, supplier, url, notes, budget_id, requested_by, status, decided_by, decided_at, bought_at, reimbursed_at, task_id, fab_reference, created_at, updated_at';

const num = (v) => Number(v ?? 0);
const money = z.number().nonnegative().max(99_999_999);

const purchaseFields = {
  item: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(99_999_999),
  unit_price: money,
  supplier: z.string().trim().max(120).nullable(),
  url: z
    .string()
    .trim()
    .max(1000)
    .regex(/^https?:\/\//i, 'Must start with http(s)://')
    .nullable()
    .or(z.literal('').transform(() => null)),
  notes: z.string().max(2000),
  budget_id: z.string().uuid().nullable(),
  task_id: z.string().uuid().nullable(),
  fab_reference: z.string().trim().max(40).nullable(),
};

// PostgREST returns numeric columns as strings or numbers depending on size; the API always sends numbers.
function toPurchase(row) {
  return { ...row, quantity: num(row.quantity), unit_price: num(row.unit_price), total: num(row.total) };
}

purchasesRouter.get(
  '/purchases',
  asyncHandler(async (req, res) => {
    let query = req.db.from('team_purchases').select(FIELDS).order('created_at', { ascending: false }).limit(500);
    if (STATUSES.includes(req.query.status)) query = query.eq('status', req.query.status);
    if (req.query.budget) query = query.eq('budget_id', req.query.budget);
    res.json(check(await query).map(toPurchase));
  }),
);

purchasesRouter.post(
  '/purchases',
  validate(z.object(purchaseFields).partial().required({ item: true })),
  asyncHandler(async (req, res) => {
    const row = check(await req.db.from('team_purchases').insert(req.body).select(FIELDS).single());
    res.status(201).json(toPurchase(row));
  }),
);

purchasesRouter.patch(
  '/purchases/:id',
  validate(
    z
      .object(purchaseFields)
      .partial()
      .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
  ),
  asyncHandler(async (req, res) => {
    const current = check(await req.db.from('team_purchases').select('status, requested_by').eq('id', req.params.id).maybeSingle());
    const isManager = req.member.role === 'manager';
    if (!isManager && !(current.status === 'requested' && current.requested_by === req.member.personId))
      throw new HttpError(403, 'Only the requester (while pending) or a manager edits it', { code: 'purchase_locked' });
    const row = check(await req.db.from('team_purchases').update(req.body).eq('id', req.params.id).select(FIELDS).maybeSingle());
    res.json(toPurchase(row));
  }),
);

purchasesRouter.post(
  '/purchases/:id/status',
  validate(z.object({ status: z.enum(STATUSES) })),
  asyncHandler(async (req, res) => {
    const current = check(await req.db.from('team_purchases').select('status').eq('id', req.params.id).maybeSingle());
    const memberMayDo = current.status === 'approved' && req.body.status === 'bought';
    if (req.member.role !== 'manager' && !memberMayDo) throw new HttpError(403, 'Managers only', { code: 'manager_only' });
    const row = check(
      await req.db.from('team_purchases').update({ status: req.body.status }).eq('id', req.params.id).select(FIELDS).maybeSingle(),
    );
    res.json(toPurchase(row));
  }),
);

purchasesRouter.delete(
  '/purchases/:id',
  asyncHandler(async (req, res) => {
    // RLS: managers, or the requester while the request is pending.
    check(await req.db.from('team_purchases').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Purchase not found');
    res.status(204).end();
  }),
);

// ---------- Budgets ----------

purchasesRouter.get(
  '/budgets',
  asyncHandler(async (req, res) => {
    const [budgets, purchases] = await Promise.all([
      req.db.from('team_budgets').select('id, name, amount, active, created_at').order('active', { ascending: false }).order('name'),
      req.db.from('team_purchases').select('budget_id, status, total').not('budget_id', 'is', null).in('status', [...COMMITTED, ...SPENT]),
    ]);
    const sums = {};
    for (const p of check(purchases)) {
      const s = (sums[p.budget_id] ??= { committed: 0, spent: 0 });
      if (COMMITTED.includes(p.status)) s.committed += num(p.total);
      else s.spent += num(p.total);
    }
    res.json(
      check(budgets).map((b) => {
        const { committed = 0, spent = 0 } = sums[b.id] ?? {};
        const amount = num(b.amount);
        const round = (v) => Math.round(v * 100) / 100;
        return { ...b, amount, committed: round(committed), spent: round(spent), remaining: round(amount - committed - spent) };
      }),
    );
  }),
);

const budgetBody = z.object({ name: z.string().trim().min(1).max(80), amount: money, active: z.boolean() });

purchasesRouter.post(
  '/budgets',
  requireManager,
  validate(budgetBody.partial().required({ name: true, amount: true })),
  asyncHandler(async (req, res) => {
    res.status(201).json(check(await req.db.from('team_budgets').insert(req.body).select('id').single()));
  }),
);

purchasesRouter.patch(
  '/budgets/:id',
  requireManager,
  validate(budgetBody.partial()),
  asyncHandler(async (req, res) => {
    res.json(check(await req.db.from('team_budgets').update(req.body).eq('id', req.params.id).select('id').maybeSingle()));
  }),
);

purchasesRouter.delete(
  '/budgets/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    check(await req.db.from('team_budgets').delete().eq('id', req.params.id).select('id').maybeSingle(), 'Budget not found');
    res.status(204).end();
  }),
);
