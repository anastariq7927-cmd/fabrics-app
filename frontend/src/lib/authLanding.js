// Invitation and password-reset emails from Supabase land on /interne with
// `#access_token=…&type=invite|recovery`. The Supabase client consumes and clears that hash when it
// loads, so its `type` is read here first: this module is imported eagerly by App.jsx, while the
// Supabase client only arrives with the lazily loaded /admin and /interne bundles.
const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.hash.slice(1));
const type = params.get('access_token') ? params.get('type') : null;

let pending = type === 'invite' || type === 'recovery' ? type : null;

// 'invite' | 'recovery' | null. The member then chooses a password; done() forgets it.
export const authLanding = {
  get type() {
    return pending;
  },
  done() {
    pending = null;
  },
};
