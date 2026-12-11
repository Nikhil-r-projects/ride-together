import { supabase } from "@/integrations/supabase/client";
import { ensureRider } from "./riderAuth";

const CODE_CHARS = "ACDEFGHJKMNPQRTUVWXY34679"; // no look-alikes (0/O, 1/I/L, 8/B, 5/S, 2/Z)

function makeCode(): string {
  let code = "";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  for (const b of bytes) code += CODE_CHARS[b % CODE_CHARS.length];
  return code;
}

export async function createGroup(rideName: string, riderName?: string, isPublic = false) {
  const riderId = await ensureRider(riderName);

  // retry a few times in the rare case a code collides
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    const { data: group, error } = await supabase
      .from("groups")
      .insert({
        name: rideName.trim() || "Group Ride",
        code,
        owner_id: riderId,
        is_public: isPublic,
        status: "active",
      })
      .select("id, code")
      .single();

    if (error) {
      if (error.code === "23505") continue; // unique violation → new code
      throw new Error(error.message);
    }

    const { error: memberError } = await supabase
      .from("group_memberships")
      .insert({ group_id: group.id, rider_id: riderId, role: "leader" });
    if (memberError) throw new Error(memberError.message);

    return { groupId: group.id, code: group.code };
  }
  throw new Error("Could not generate a unique ride code, try again");
}

export async function joinGroup(code: string, riderName?: string) {
  await ensureRider(riderName);
  const { data, error } = await supabase.rpc("join_group_by_code", {
    group_code: code.toUpperCase().replace(/[^A-Z0-9]/g, ""),
  });
  if (error) throw new Error(error.message || "Could not join ride");
  // the server returns null for a wrong code (and counts it toward the brute-force limit)
  if (!data) throw new Error("No active ride with that code. Check it with the leader — rides that were ended can't be joined.");
  return { groupId: data as string };
}
