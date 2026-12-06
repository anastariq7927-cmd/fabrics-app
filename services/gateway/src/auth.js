import { supabasePublic, supabaseAsUser, bearerToken, HttpError } from '@fabrics/shared';

// Authenticator assurance level of the session ("aal1" = password only, "aal2" = second factor
// verified). getUser() has already checked the token's signature, so reading the claim is safe.
function assuranceLevel(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).aal ?? 'aal1';
  } catch {
    return 'aal1';
  }
}

async function resolveUser(req) {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'Unauthorized');

  const { data, error } = await supabasePublic().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Invalid or expired session');

  // RLS only lets a user see their own row in admins, so this query runs as them.
  const { data: admin } = await supabaseAsUser(token)
    .from('admins')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle();

  // isAdmin: listed in public.admins. Admin rights also need a session verified by MFA (aal2):
  // the admin app uses `mfa` to send a listed admin to enrolment or to the code screen.
  const aal = assuranceLevel(token);
  return { id: data.user.id, email: data.user.email, isAdmin: Boolean(admin), mfa: aal === 'aal2' };
}

export function requireUser(req, _res, next) {
  resolveUser(req)
    .then((user) => {
      req.user = user;
      next();
    })
    .catch(next);
}

export function requireAdmin(req, res, next) {
  requireUser(req, res, (err) => {
    if (err) return next(err);
    if (!req.user.isAdmin) return next(new HttpError(403, 'Admins only'));
    if (!req.user.mfa) return next(new HttpError(403, 'Two-factor authentication required'));
    next();
  });
}
