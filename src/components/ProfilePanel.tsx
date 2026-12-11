import { useEffect, useState } from "react";
import { X, UserRound, Bike, Droplet, Phone, Copy, Check, LogOut, Flag, Share2, Crown, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { saveRiderName } from "@/lib/riderAuth";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

interface ProfilePanelProps {
  riderId: string | null;
  groupId: string | null;
  rideName: string;
  rideCode: string;
  isLeader: boolean;
  recording: boolean;
  onClose: () => void;
  onShareCode: () => void;
  /** leave = only me; end = finish the ride for everyone (leader) */
  onExit: (mode: "leave" | "end") => Promise<void>;
}

interface Profile {
  display_name: string;
  bike: string;
  blood_group: string;
  emergency_name: string;
  emergency_phone: string;
  avatar_url: string;
}

const EMPTY: Profile = { display_name: "", bike: "", blood_group: "", emergency_name: "", emergency_phone: "", avatar_url: "" };

export function ProfilePanel({ riderId, groupId, rideName, rideCode, isLeader, recording, onClose, onShareCode, onExit }: ProfilePanelProps) {
  const { toast } = useToast();
  const [p, setP] = useState<Profile>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<null | "leave" | "end">(null);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!riderId) { setLoaded(true); return; }
    supabase
      .from("riders")
      .select("display_name, bike, blood_group, emergency_name, emergency_phone, avatar_url")
      .eq("id", riderId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          const d = data as Partial<Record<keyof Profile, string | null>>;
          setP({
            display_name: d.display_name || "",
            bike: d.bike || "",
            blood_group: d.blood_group || "",
            emergency_name: d.emergency_name || "",
            emergency_phone: d.emergency_phone || "",
            avatar_url: d.avatar_url || "",
          });
        }
        setLoaded(true);
      });
  }, [riderId]);

  const save = async () => {
    if (!riderId) return;
    const phone = p.emergency_phone.replace(/[^\d+ ]/g, "").trim();
    if (phone && !/^\+?[0-9 ]{6,18}$/.test(phone)) {
      toast({ title: "Check the emergency phone number", variant: "destructive" });
      return;
    }
    setSaving(true);
    const name = p.display_name.trim().slice(0, 30) || "Rider";
    const { error } = await supabase.from("riders").update({
      display_name: name,
      bike: p.bike.trim().slice(0, 40) || null,
      blood_group: p.blood_group || null,
      emergency_name: p.emergency_name.trim().slice(0, 40) || null,
      emergency_phone: phone || null,
    } as never).eq("id", riderId);
    setSaving(false);
    if (error) { toast({ title: "Couldn't save", description: error.message, variant: "destructive" }); return; }
    saveRiderName(name);
    toast({ title: "Profile saved", description: "Your crew sees this if you send an SOS." });
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(rideCode); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };

  const doExit = async (mode: "leave" | "end") => {
    setExiting(true);
    try { await onExit(mode); } finally { setExiting(false); }
  };

  const field = "w-full h-11 rounded-xl bg-secondary/60 border border-border px-3 text-sm outline-none focus:border-primary";

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex flex-col animate-fade-in" role="dialog" aria-label="Your profile">
      <div className="safe-area-top flex items-center justify-between px-4 py-3 border-b border-border/50">
        <h2 className="font-display text-lg font-semibold">Profile</h2>
        <button onClick={onClose} aria-label="Close profile" className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center"><X className="w-5 h-5" /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5 max-w-lg w-full mx-auto">
        {/* Ride card */}
        <div className="glass-card p-4">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">You're in this ride</p>
          <div className="mt-1 flex items-center gap-2">
            {isLeader && <Crown className="w-4 h-4 text-primary" />}
            <p className="font-display text-xl font-bold truncate">{rideName}</p>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="font-mono text-lg tracking-[0.3em] bg-secondary rounded-lg px-3 py-1.5">{rideCode}</span>
            <button onClick={copy} className="h-9 px-3 rounded-lg bg-secondary text-xs flex items-center gap-1.5">
              {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Copied" : "Copy"}
            </button>
            <button onClick={onShareCode} className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5" /> Invite
            </button>
          </div>
        </div>

        {/* Profile */}
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            {p.avatar_url
              ? <img src={p.avatar_url} alt="" referrerPolicy="no-referrer" className="w-14 h-14 rounded-full" />
              : <div className="w-14 h-14 rounded-full bg-primary/20 flex items-center justify-center"><UserRound className="w-6 h-6 text-primary" /></div>}
            <div className="flex-1">
              <label className="text-xs text-muted-foreground">Name</label>
              <input className={field} value={p.display_name} maxLength={30} onChange={e => setP({ ...p, display_name: e.target.value })} placeholder="Your name" />
            </div>
          </div>

          <div>
            <label className="text-xs text-muted-foreground flex items-center gap-1.5"><Bike className="w-3.5 h-3.5" /> Bike</label>
            <input className={field} value={p.bike} maxLength={40} onChange={e => setP({ ...p, bike: e.target.value })} placeholder="e.g. Royal Enfield Himalayan · KA 01 AB 1234" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground flex items-center gap-1.5"><Droplet className="w-3.5 h-3.5" /> Blood group</label>
            <div className="mt-1 grid grid-cols-4 gap-2">
              {BLOOD.map(b => (
                <button key={b} onClick={() => setP({ ...p, blood_group: p.blood_group === b ? "" : b })}
                  className={cn("h-10 rounded-xl text-sm font-semibold border", p.blood_group === b ? "bg-destructive/20 border-destructive text-destructive" : "bg-secondary/60 border-border")}>
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" /> Emergency contact</label>
              <input className={field} value={p.emergency_name} maxLength={40} onChange={e => setP({ ...p, emergency_name: e.target.value })} placeholder="Name" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Phone</label>
              <input className={field} value={p.emergency_phone} inputMode="tel" maxLength={18} onChange={e => setP({ ...p, emergency_phone: e.target.value })} placeholder="+91 98xxx xxxxx" />
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">Only riders in your current ride can see this — it's for emergencies.</p>

          <button onClick={save} disabled={!loaded || saving} className="w-full h-12 rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save profile
          </button>
        </div>

        {/* Exit */}
        <div className="pt-2 border-t border-border/50 space-y-2">
          {confirm ? (
            <div className="glass-card p-4 border border-destructive/40 space-y-3">
              <p className="font-semibold">{confirm === "end" ? "End this ride for everyone?" : "Leave this ride?"}</p>
              <p className="text-sm text-muted-foreground">
                {confirm === "end"
                  ? "Everyone stops sharing location and the code stops working."
                  : "You'll stop sharing your location and disappear from the crew map. You can rejoin with the code."}
                {recording && " Your recording will be saved first."}
              </p>
              <div className="flex gap-2">
                <button onClick={() => setConfirm(null)} className="flex-1 h-11 rounded-xl bg-secondary font-medium">Stay</button>
                <button onClick={() => doExit(confirm)} disabled={exiting} className="flex-1 h-11 rounded-xl bg-destructive text-destructive-foreground font-semibold flex items-center justify-center gap-2">
                  {exiting && <Loader2 className="w-4 h-4 animate-spin" />} {confirm === "end" ? "End ride" : "Leave"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button onClick={() => setConfirm("leave")} className="w-full h-12 rounded-xl border border-destructive/50 text-destructive font-semibold flex items-center justify-center gap-2">
                <LogOut className="w-4 h-4" /> Exit ride
              </button>
              {isLeader && (
                <button onClick={() => setConfirm("end")} className="w-full h-11 rounded-xl text-sm text-muted-foreground flex items-center justify-center gap-2">
                  <Flag className="w-4 h-4" /> End ride for everyone
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
