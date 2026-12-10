import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { api } from '../api/client';

// Supabase session + the gateway's view of the user (/auth/me: isAdmin, team role).
// session: undefined while loading, null when signed out. me: null until /auth/me answers.
export function useAuthSession() {
  const [session, setSession] = useState(undefined);
  const [me, setMe] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Supabase emits auth events on load, on window focus and on token refresh, each with a new
    // session object. Keep the previous one when nothing changed so the page doesn't remount
    // (and lose a half-typed form).
    // Both sides must exist: with no session at all, `undefined === undefined` would keep the
    // "still loading" state forever instead of showing the login screen.
    const keep = (s) => setSession((prev) => (prev && s && prev.access_token === s.access_token ? prev : (s ?? null)));
    supabase.auth.getSession().then(({ data }) => keep(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => keep(s ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  // The role check depends on who is signed in, not on each refreshed token.
  const userId = session?.user?.id;
  const tokenRef = useRef(null);
  tokenRef.current = session?.access_token ?? null;
  useEffect(() => {
    setMe(null);
    if (userId) api.me(tokenRef.current).then(setMe).catch(() => setMe({ isAdmin: false, team: null }));
  }, [userId, attempt]);

  return {
    session,
    me,
    token: session?.access_token ?? null,
    signOut: () => supabase.auth.signOut(),
    // Re-reads /auth/me, e.g. after a manager changed the user's own role.
    refreshMe: () => setAttempt((n) => n + 1),
  };
}
