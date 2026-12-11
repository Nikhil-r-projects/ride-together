import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface AuthProviders {
  google: boolean;
  guest: boolean;
  loaded: boolean;
}

/** Reads which sign-in methods are switched on in Supabase (public settings endpoint, no secrets). */
export function useAuthProviders(): AuthProviders {
  const [state, setState] = useState<AuthProviders>({ google: false, guest: true, loaded: false });
  useEffect(() => {
    let alive = true;
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (!alive || !s) return;
        setState({
          google: !!s.external?.google,
          guest: !!(s.external?.anonymous_users ?? s.anonymous_users ?? true),
          loaded: true,
        });
      })
      .catch(() => alive && setState((p) => ({ ...p, loaded: true })));
    return () => { alive = false; };
  }, []);
  return state;
}

/** The signed-in non-guest user (e.g. Google), kept in sync with auth changes. */
export function useAccount() {
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  const account = user && !user.is_anonymous ? user : null;
  const name: string =
    (account?.user_metadata?.full_name as string) || (account?.user_metadata?.name as string) || "";
  const avatar: string = (account?.user_metadata?.avatar_url as string) || "";
  return { account, name, avatar };
}

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin + "/" },
  });
  if (error) throw error;
}

export async function signOut() {
  await supabase.auth.signOut();
}
