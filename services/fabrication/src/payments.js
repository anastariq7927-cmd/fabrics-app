// Online payment of quotes with HelloAsso Checkout.
//
//   1. The requester clicks "Pay" on the tracking page → startCheckout() creates a fab_payments row
//      and a HelloAsso checkout intent for the exact quote total, and returns its redirect URL.
//   2. They pay on HelloAsso, which sends them back to the tracking page and notifies us (webhook).
//   3. Whatever triggers it (return to the site, webhook, periodic poll, staff button), the payment
//      is only marked paid after re-reading the checkout intent from the HelloAsso API
//      (checkPayment). Nothing in a redirect or a notification is trusted on its own.
import { supabaseService, HttpError } from '@fabrics/shared';
import { createCheckoutIntent, getCheckoutIntent, helloAssoConfig, HelloAssoError, paymentOutcome, splitName } from './helloasso.js';
import { notifyClient, notifyTeamPayment } from './notify.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
// A checkout link lives 15 minutes; HelloAsso says to treat it as abandoned after 45 without news.
// Payments are still re-checked for 2 days before being marked expired, in case a notification was lost.
const EXPIRE_AFTER = 2 * DAY;
const MAX_ATTEMPTS_PER_HOUR = 10;

export const toCents = (eur) => Math.round(Number(eur) * 100);

const SITE_URL = () => (process.env.HELLOASSO_RETURN_BASE_URL || process.env.PUBLIC_SITE_URL || 'http://localhost:5173').replace(/\/$/, '');

export function returnUrls(request) {
  const page = `${SITE_URL()}/${request.locale ?? 'fr'}/fabrication/suivi/${request.tracking_token}`;
  return { returnUrl: `${page}?payment=return`, backUrl: `${page}?payment=back`, errorUrl: `${page}?payment=error` };
}

/**
 * What a checked payment means for its request (pure, unit-tested).
 *   advance:  the request moves from "quoted" to "paid";
 *   mismatch: money arrived but does not match the current quote → staff must look.
 */
export function paymentDecision({ payment, request, outcome }) {
  if (!outcome.paid) return { paid: false, advance: false, mismatch: false };
  const quoteCents = request?.quote?.total != null ? toCents(request.quote.total) : null;
  const enough = outcome.paidCents >= payment.amount_cents;
  const matchesQuote = quoteCents !== null && payment.amount_cents === quoteCents;
  const ok = enough && matchesQuote;
  return { paid: true, advance: ok && request.status === 'quoted', mismatch: !ok };
}

async function addEvent(db, request_id, type, message, isPublic) {
  const { error } = await db.from('fab_request_events').insert({ request_id, type, message, public: isPublic, actor: 'HelloAsso' });
  if (error) throw error;
}

const eur = (cents) => `${(cents / 100).toFixed(2)} €`;

/** Creates a HelloAsso checkout for the request's current quote and returns { redirectUrl }. */
export async function startCheckout(request, db = supabaseService()) {
  const config = helloAssoConfig();
  if (!config.enabled) throw new HttpError(503, 'Online payment is not configured', { code: 'payment_unavailable' });
  if (request.status !== 'quoted' || !(request.quote?.total > 0))
    throw new HttpError(409, 'Nothing to pay for this request', { code: 'not_payable' });
  const today = new Date().toISOString().slice(0, 10);
  if (request.quote.valid_until && request.quote.valid_until < today)
    throw new HttpError(409, 'The quote has expired', { code: 'quote_expired' });

  const { count, error: countError } = await db
    .from('fab_payments')
    .select('id', { count: 'exact', head: true })
    .eq('request_id', request.id)
    .gte('created_at', new Date(Date.now() - 60 * MINUTE).toISOString());
  if (countError) throw countError;
  if (count >= MAX_ATTEMPTS_PER_HOUR) throw new HttpError(429, 'Too many payment attempts', { code: 'too_many_attempts' });

  const amountCents = toCents(request.quote.total);
  const { data: payment, error } = await db
    .from('fab_payments')
    .insert({ request_id: request.id, environment: config.env, amount_cents: amountCents })
    .select('id')
    .single();
  if (error) throw error;

  const name = splitName(request.name);
  let intent;
  try {
    intent = await createCheckoutIntent(config, {
      amountCents,
      itemName: `FabriCS ${request.reference}`,
      ...returnUrls(request),
      payer: name ? { ...name, email: request.email } : undefined,
      metadata: { payment_id: payment.id, reference: request.reference },
    });
  } catch (err) {
    await db.from('fab_payments').delete().eq('id', payment.id);
    console.error('[fabrication] HelloAsso checkout failed:', err.message, err.body ? JSON.stringify(err.body) : '');
    throw new HttpError(502, 'The payment provider is unavailable', { code: 'payment_provider_error' });
  }

  const { error: updateError } = await db.from('fab_payments').update({ checkout_intent_id: intent.id }).eq('id', payment.id);
  if (updateError) throw updateError;
  return { redirectUrl: intent.redirectUrl };
}

/**
 * Re-reads one pending payment from HelloAsso and applies the result. Idempotent: a payment is
 * marked paid (and the request advanced, the e-mails sent) only by the first check that sees it.
 * Returns the payment status after the check.
 */
export async function checkPayment(payment, db = supabaseService()) {
  if (payment.status !== 'pending' || !payment.checkout_intent_id) return payment.status;
  const config = helloAssoConfig();
  if (!config.enabled || config.env !== payment.environment) return payment.status;

  const intent = await getCheckoutIntent(config, payment.checkout_intent_id);
  const outcome = paymentOutcome(intent);
  const now = new Date().toISOString();

  if (!outcome.paid) {
    const expired = Date.now() - Date.parse(payment.created_at) > EXPIRE_AFTER;
    await db
      .from('fab_payments')
      .update({ last_checked_at: now, ...(expired ? { status: 'expired' } : {}) })
      .eq('id', payment.id)
      .eq('status', 'pending');
    return expired ? 'expired' : 'pending';
  }

  // Only the first check to flip pending → paid gets the row back and does the follow-up.
  const { data: flipped, error } = await db
    .from('fab_payments')
    .update({ status: 'paid', order_id: outcome.orderId, paid_cents: outcome.paidCents, paid_at: outcome.paidAt, last_checked_at: now })
    .eq('id', payment.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!flipped) return 'paid';

  const { data: request, error: requestError } = await db.from('fab_requests').select('*').eq('id', payment.request_id).maybeSingle();
  if (requestError) throw requestError;
  if (!request) return 'paid';

  const decision = paymentDecision({ payment, request, outcome });
  if (decision.advance) {
    const { data: updated, error: advanceError } = await db
      .from('fab_requests')
      .update({ status: 'paid' })
      .eq('id', request.id)
      .eq('status', 'quoted')
      .select()
      .maybeSingle();
    if (advanceError) throw advanceError;
    if (updated) {
      await addEvent(db, request.id, 'paid', null, true);
      notifyClient('paid', updated);
    }
  } else if (decision.mismatch) {
    await addEvent(
      db,
      request.id,
      'note',
      `Paiement HelloAsso reçu (${eur(outcome.paidCents)}, commande ${outcome.orderId}) qui ne correspond pas au devis actuel ` +
        `(demandé : ${eur(payment.amount_cents)}, devis : ${request.quote?.total ?? '—'} €). Statut non modifié : à vérifier.`,
      false,
    );
  }
  notifyTeamPayment(request, outcome.paidCents, outcome.orderId, decision.mismatch);
  return 'paid';
}

/** Checks the request's pending payments (on return from HelloAsso, or from the back office). */
export async function checkRequestPayments(requestId, db = supabaseService()) {
  const { data, error } = await db
    .from('fab_payments')
    .select('*')
    .eq('request_id', requestId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw error;
  const results = [];
  for (const payment of data) results.push(await checkPayment(payment, db));
  return results;
}

/**
 * Webhook body from HelloAsso ({ eventType, data, metadata }). It only tells us which payment to
 * look at: the metadata we sent with the checkout, or the checkout intent id.
 */
export async function handleNotification(body, db = supabaseService()) {
  const paymentId = body?.metadata?.payment_id;
  const intentId = Number(body?.data?.checkoutIntentId ?? body?.data?.checkoutIntent?.id);
  let query = db.from('fab_payments').select('*');
  if (typeof paymentId === 'string' && /^[0-9a-f-]{36}$/i.test(paymentId)) query = query.eq('id', paymentId);
  else if (Number.isSafeInteger(intentId) && intentId > 0) query = query.eq('checkout_intent_id', intentId);
  else return 'ignored';
  const { data: payment, error } = await query.maybeSingle();
  if (error) throw error;
  if (!payment) return 'unknown';
  return checkPayment(payment, db);
}

/** Public view of a request's payments for the tracking page. */
export async function paymentSummary(requestId, db = supabaseService()) {
  const { data, error } = await db
    .from('fab_payments')
    .select('status, paid_at, created_at')
    .eq('request_id', requestId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  const paid = data.find((p) => p.status === 'paid');
  return {
    online: helloAssoConfig().enabled,
    status: paid ? 'paid' : data.some((p) => p.status === 'pending') ? 'pending' : null,
    paidAt: paid?.paid_at ?? null,
  };
}

/**
 * Safety net for lost notifications: every 10 minutes, re-checks pending payments that have not
 * been looked at for 5 minutes. On in production (HELLOASSO_POLL=off disables it; =on forces it).
 */
export function startPaymentPoller() {
  const flag = process.env.HELLOASSO_POLL;
  const enabled = flag ? flag === 'on' : process.env.NODE_ENV === 'production';
  if (!enabled || !helloAssoConfig().enabled) return;
  const run = async () => {
    const db = supabaseService();
    const staleBefore = new Date(Date.now() - 5 * MINUTE).toISOString();
    const { data, error } = await db
      .from('fab_payments')
      .select('*')
      .eq('status', 'pending')
      .not('checkout_intent_id', 'is', null)
      .or(`last_checked_at.is.null,last_checked_at.lt."${staleBefore}"`)
      .order('created_at')
      .limit(25);
    if (error) throw error;
    for (const payment of data) {
      try {
        await checkPayment(payment, db);
      } catch (err) {
        if (!(err instanceof HelloAssoError)) throw err;
        console.error('[fabrication] payment check failed:', payment.id, err.message);
      }
    }
  };
  const safeRun = () => run().catch((err) => console.error('[fabrication] payment poll failed:', err.message ?? err));
  setTimeout(safeRun, MINUTE).unref();
  setInterval(safeRun, 10 * MINUTE).unref();
}
