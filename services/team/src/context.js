// Shared plumbing for the team routes: every query runs as the signed-in user, so the RLS
// policies (private.is_team_member / is_team_manager) stay the final guard.
import { bearerToken, HttpError, supabaseAsUser } from '@fabrics/shared';

export function teamContext(req, res, next) {
  const token = bearerToken(req);
  if (!token) return next(new HttpError(401, 'Unauthorized'));
  req.token = token;
  req.db = supabaseAsUser(token);
  // Set by the gateway after it checked the membership; used for UX and audit, not for access.
  req.member = {
    userId: req.headers['x-team-user'] || null,
    personId: req.headers['x-team-person'] || null,
    role: req.headers['x-team-role'] || 'member',
  };
  res.set('Cache-Control', 'no-store');
  next();
}

// Turns a PostgREST/Postgres error into an HTTP error the front can translate (details.code).
export function dbError(error) {
  if (error.code === '23505') return new HttpError(409, 'Already exists', { code: 'duplicate' });
  if (error.code === '42501') return new HttpError(403, 'Not allowed', { code: 'forbidden' });
  if (error.code === 'P0001' && error.hint === 'last_manager')
    return new HttpError(409, 'The team needs at least one manager', { code: 'last_manager' });
  if (error.code === '22P02') return new HttpError(400, 'Invalid id', { code: 'invalid_id' });
  return error;
}

export function check({ data, error }, notFound = 'Not found') {
  if (error) throw dbError(error);
  if (data === null) throw new HttpError(404, notFound);
  return data;
}

export function requireManager(req, _res, next) {
  if (req.member.role !== 'manager') return next(new HttpError(403, 'Managers only', { code: 'manager_only' }));
  next();
}
