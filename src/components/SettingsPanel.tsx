import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  X, Gauge, Navigation, CloudSun, LayoutGrid, Zap, Users, Volume2, Sun, Battery, CircleDot,
  Bell, Vibrate, Sparkles, MessageSquareText, Download, UserRound, Trash2, LogOut, RotateCcw, Shield, Smartphone, ShieldAlert } from "lucide-react";
import { useSettings, resetSettings, type RideSettings } from "@/lib/settings";
import { useInstallPrompt, promptInstall } from "@/lib/pwa";
import { supabase } from "@/integrations/supabase/client";
import { ensureRider, getSavedRiderName, saveRiderName } from "@/lib/riderAuth";
import { useToast } from "@/hooks/use-toast";

interface SettingsPanelProps {
  onClose: () => void;
  className?: string;
}

const HUD_ITEMS: { key: keyof RideSettings["hud"]; label: string; icon: ReactNode }[] = [
  { key: "speed", label: "Speedometer", icon: <Gauge className="w-4 h-4" /> },
  { key: "turnCard", label: "Next turn / search", icon: <Navigation className="w-4 h-4" /> },
  { key: "statsBar", label: "ETA & distance bar", icon: <LayoutGrid className="w-4 h-4" /> },
  { key: "weather", label: "Weather", icon: <CloudSun className="w-4 h-4" /> },
  { key: "quickActions", label: "Quick actions", icon: <Zap className="w-4 h-4" /> },
  { key: "groupGap", label: "Gap to leader", icon: <Users className="w-4 h-4" /> },
];

const SPEED_ALERTS = [0, 60, 80, 100, 120];

export function SettingsPanel({ onClose, className }: SettingsPanelProps) {
  const { settings, set, setHud } = useSettings();
  const { canInstall, iosHint, installed } = useInstallPrompt();
  const [name, setName] = useState(getSavedRiderName());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const saveName = async () => {
    const clean = name.trim().slice(0, 30);
    if (!clean) return;
    saveRiderName(clean);
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      try { await ensureRider(clean); } catch { /* offline — saved locally */ }
    }
    toast({ title: "Name updated" });
  };

  const deleteEverything = async () => {
    setBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { error } = await supabase.rpc("delete_my_data");
        if (error) throw error;
        await supabase.auth.signOut();
      }
      Object.keys(localStorage).filter(k => k.startsWith("ride-together:")).forEach(k => localStorage.removeItem(k));
      toast({ title: "All your data was deleted" });
      navigate("/");
      onClose();
    } catch (e) {
      toast({ title: "Couldn't delete data", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate("/");
    onClose();
  };

  return (
    <div className={cn("fixed inset-0 z-50 bg-background flex flex-col animate-fade-in", className)} role="dialog" aria-label="Settings">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border pt-[max(12px,env(safe-area-inset-top))]">
        <h2 className="font-display font-semibold text-lg">Settings</h2>
        <button onClick={onClose} className="w-10 h-10 rounded-full hover:bg-secondary flex items-center justify-center" aria-label="Close settings">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* HUD builder */}
        <Section title="Ride screen" hint="Choose what's on your map while riding. Less is safer.">
          <div className="grid grid-cols-2 gap-2">
            {HUD_ITEMS.map(item => {
              const on = settings.hud[item.key];
              return (
                <button
                  key={item.key}
                  onClick={() => setHud(item.key, !on)}
                  aria-pressed={on}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-all active:scale-[0.97]",
                    on ? "border-primary bg-primary/10" : "border-border bg-secondary/40 opacity-70"
                  )}
                >
                  <div className={cn("mb-2", on ? "text-primary" : "text-muted-foreground")}>{item.icon}</div>
                  <p className="text-sm font-medium leading-tight">{item.label}</p>
                  <p className="text-[11px] text-muted-foreground">{on ? "Shown" : "Hidden"}</p>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Riding">
          <Row icon={<Volume2 className="w-4 h-4" />} label="Voice directions" hint="Spoken turn-by-turn">
            <Switch checked={settings.voice} onCheckedChange={v => set({ voice: v })} />
          </Row>
          <Row icon={<MessageSquareText className="w-4 h-4" />} label="Read messages aloud" hint="Hear the group's chat without touching your phone">
            <Switch checked={settings.readAloud} onCheckedChange={v => set({ readAloud: v })} />
          </Row>
          <Row icon={<ShieldAlert className="w-4 h-4" />} label="Crash detection" hint="After a hard fall it asks “Are you OK?”, then sends SOS in 30 s">
            <Switch checked={settings.crashDetect} onCheckedChange={v => set({ crashDetect: v })} />
          </Row>
          <Row icon={<Sun className="w-4 h-4" />} label="Keep screen on" hint="Needed for GPS to keep tracking">
            <Switch checked={settings.keepScreenOn} onCheckedChange={v => set({ keepScreenOn: v })} />
          </Row>
          <Row icon={<Battery className="w-4 h-4" />} label="Battery saver" hint="Share location every 8 s instead of 3 s">
            <Switch checked={settings.batterySaver} onCheckedChange={v => set({ batterySaver: v })} />
          </Row>
          <Row icon={<CircleDot className="w-4 h-4" />} label="Auto-record rides" hint="Start recording when you open a group ride">
            <Switch checked={settings.autoRecord} onCheckedChange={v => set({ autoRecord: v })} />
          </Row>
          <Row icon={<Sparkles className="w-4 h-4" />} label="Ride Wrapped after rides" hint="Fun award cards — you can always skip">
            <Switch checked={settings.wrapped} onCheckedChange={v => set({ wrapped: v })} />
          </Row>
          <div className="pt-1">
            <p className="text-sm font-medium mb-2 flex items-center gap-2"><Gauge className="w-4 h-4 text-primary" /> Speed alert</p>
            <div className="flex gap-2">
              {SPEED_ALERTS.map(v => (
                <button
                  key={v}
                  onClick={() => set({ speedAlert: v })}
                  className={cn(
                    "flex-1 h-9 rounded-lg text-sm font-semibold border transition-colors",
                    settings.speedAlert === v ? "border-primary bg-primary/15 text-primary" : "border-border bg-secondary/40"
                  )}
                >
                  {v === 0 ? "Off" : v}
                </button>
              ))}
            </div>
          </div>
        </Section>

        <Section title="Alerts">
          <Row icon={<Bell className="w-4 h-4" />} label="Alert sound">
            <Switch checked={settings.alertSound} onCheckedChange={v => set({ alertSound: v })} />
          </Row>
          <Row icon={<Vibrate className="w-4 h-4" />} label="Vibrate">
            <Switch checked={settings.alertVibrate} onCheckedChange={v => set({ alertVibrate: v })} />
          </Row>
        </Section>

        {!installed && (
          <Section title="App">
            {canInstall ? (
              <button onClick={() => promptInstall()} className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2">
                <Download className="w-4 h-4" /> Install Ride Together
              </button>
            ) : iosHint ? (
              <p className="text-sm text-muted-foreground flex gap-2"><Smartphone className="w-4 h-4 shrink-0 mt-0.5" /> On iPhone: tap Share, then “Add to Home Screen” for a full-screen app.</p>
            ) : (
              <p className="text-sm text-muted-foreground flex gap-2"><Smartphone className="w-4 h-4 shrink-0 mt-0.5" /> Use your browser menu → “Install app” / “Add to Home screen”.</p>
            )}
          </Section>
        )}

        <Section title="Account">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <UserRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={30}
                placeholder="Your name"
                className="w-full h-10 rounded-lg bg-secondary pl-9 pr-3 text-sm outline-none focus:ring-2 ring-primary"
                aria-label="Your name"
              />
            </div>
            <button onClick={saveName} className="h-10 px-4 rounded-lg bg-secondary font-medium text-sm">Save</button>
          </div>
          <button onClick={signOut} className="w-full h-10 rounded-lg bg-secondary text-sm font-medium flex items-center justify-center gap-2">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
          {confirmDelete ? (
            <div className="rounded-xl border border-destructive/50 bg-destructive/10 p-3 space-y-2">
              <p className="text-sm">This deletes your profile, rides you saved, rides you created and your messages. It can't be undone.</p>
              <div className="flex gap-2">
                <button onClick={deleteEverything} disabled={busy} className="flex-1 h-9 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold disabled:opacity-60">
                  {busy ? "Deleting…" : "Delete everything"}
                </button>
                <button onClick={() => setConfirmDelete(false)} className="flex-1 h-9 rounded-lg bg-secondary text-sm">Cancel</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className="w-full h-10 rounded-lg text-destructive text-sm font-medium flex items-center justify-center gap-2 hover:bg-destructive/10">
              <Trash2 className="w-4 h-4" /> Delete my data
            </button>
          )}
          <button onClick={resetSettings} className="w-full h-10 rounded-lg text-muted-foreground text-sm flex items-center justify-center gap-2 hover:bg-secondary">
            <RotateCcw className="w-4 h-4" /> Reset settings
          </button>
        </Section>

        <p className="text-[11px] text-muted-foreground flex gap-2 leading-relaxed">
          <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          Your live location is shared only with riders in your current ride. Raw GPS points are deleted after 30 days; your saved rides stay until you delete them.
        </p>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">{title}</h3>
      {hint && <p className="text-xs text-muted-foreground mb-3">{hint}</p>}
      <div className={cn("space-y-3", !hint && "mt-2")}>{children}</div>
    </section>
  );
}

function Row({ icon, label, hint, children }: { icon: ReactNode; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <span className="text-primary mt-0.5">{icon}</span>
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
