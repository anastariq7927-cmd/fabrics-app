import { supabasePublic, supabaseAsUser, bearerToken, HttpError } from '@fabrics/shared';

async function resolveUser(req) {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'Unauthorized');

  const { data, error } = await supabasePublic().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Invalid or expired session');

  // Both queries run as the user: RLS only lets them see their own row in admins, and the team
  // tables only to team members, so a non-member simply gets nothing back.
  const db = supabaseAsUser(token);
  const [{ data: admin }, { data: member }] = await Promise.all([
    db.from('admins').select('user_id').eq('user_id', data.user.id).maybeSingle(),
    db.from('team_members').select('role, person_id').eq('user_id', data.user.id).maybeSingle(),
  ]);

  return {
    id: data.user.id,
    email: data.user.email,
    isAdmin: Boolean(admin),
    team: member ? { role: member.role, personId: member.person_id } : null,
  };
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
    next();
  });
}

export function requireTeam(req, res, next) {
  requireUser(req, res, (err) => {
    if (err) return next(err);
    if (!req.user.team) return next(new HttpError(403, 'Team members only'));
    next();
  });
}
