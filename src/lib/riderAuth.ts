import { supabase } from "@/integrations/supabase/client";

const NAME_KEY = "ride-together:rider-name";

export function getSavedRiderName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || "";
  } catch {
    return "";
  }
}

export function saveRiderName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* storage unavailable — ignore */
  }
}

/**
 * Makes sure there is a signed-in user (anonymous sign-in, no email needed)
 * and a matching row in `riders`. Returns the rider id.
 */
export async function ensureRider(displayName?: string): Promise<string> {
  let { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error || !data.session) {
      throw new Error(
        error?.message?.includes("Anonymous")
          ? "Sign-in is switched off on the server. Turn on Google or guest sign-ins in Supabase → Authentication → Sign In / Providers."
          : error?.message || "Could not sign in"
      );
    }
    session = data.session;
  }

  const userId = session.user.id;
  const name = (displayName || getSavedRiderName() || "Rider").trim().slice(0, 30);

  const { data: existing } = await supabase
    .from("riders")
    .select("id, display_name")
    .eq("user_id", userId)
    .maybeSingle();

  if (existing) {
    if (displayName && existing.display_name !== name) {
      await supabase.from("riders").update({ display_name: name }).eq("id", existing.id);
    }
    return existing.id;
  }

  // username must be unique — suffix with part of the user id
  const username = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "") || "rider"}_${userId.slice(0, 6)}`;
  const { data: created, error } = await supabase
    .from("riders")
    .insert({ user_id: userId, username, display_name: name, is_online: true })
    .select("id")
    .single();

  if (error || !created) throw new Error(error?.message || "Could not create rider profile");
  return created.id;
}
