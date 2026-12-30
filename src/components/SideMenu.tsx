import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  X, Bike, Users, History, Home as HomeIcon, Briefcase, Star, Download, ShieldCheck, LogOut, LogIn,
  ChevronRight, Loader2, UserRound, Share2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useInstallPrompt, promptInstall } from "@/lib/pwa";
import { isNativeApp, APK_DOWNLOAD_URL } from "@/lib/native";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  account: User | null;
  avatar: string;
  name: string;
  starting: boolean;
  homeName?: string;
  workName?: string;
  savedCount: number;
  onStartRide: () => void;
  onJoinRide: () => void;
  onHistory: () => void;
  onHome: () => void;
  onWork: () => void;
  onSaved: () => void;
  onShareApp: () => void;
  onProfile: () => void;
  onAdmin: () => void;
  onSignOut: () => void;
}

/** Slide-out menu (left), like the Google Maps drawer. Ride Together lives here. */
export function SideMenu(p: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const { canInstall } = useInstallPrompt();
  const showApk = /android/i.test(navigator.userAgent) && !isNativeApp();

  useEffect(() => {
    if (!p.open || !p.account) return;
    (supabase.rpc as unknown as (f: string) => Promise<{ data: unknown; error: unknown }>)("admin_whoami")
      .then(({ data, error }) => setIsAdmin(!error && data === true), () => {});
  }, [p.open, p.account]);

  // Esc closes; focus moves into the menu when it opens
  useEffect(() => {
    if (!p.open) return;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") p.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.open]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (fn: () => void) => () => { p.onClose(); fn(); };

  return (
    <div className={cn("absolute inset-0 z-50", !p.open && "pointer-events-none")} aria-hidden={!p.open}>
      <div onClick={p.onClose} className={cn("absolute inset-0 bg-black/50 transition-opacity duration-200", p.open ? "opacity-100" : "opacity-0")} />
      <div
        ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Menu"
        className={cn(
          "absolute top-0 bottom-0 left-0 w-[86%] max-w-[340px] bg-background shadow-2xl flex flex-col outline-none",
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          p.open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* header: logo + you */}
        <div className="pt-[max(env(safe-area-inset-top),16px)] px-4 pb-4 border-b border-border/60">
          <div className="flex items-center justify-between">
            <img src="/logo-wordmark.svg" alt="mapz" className="h-7 w-auto" />
            <button onClick={p.onClose} aria-label="Close menu" className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-muted-foreground"><X className="w-5 h-5" /></button>
          </div>
          <button onClick={go(p.onProfile)} className="mt-3 w-full flex items-center gap-3 text-left rounded-2xl p-2 -mx-2 active:bg-secondary/60">
            <span className="w-11 h-11 rounded-full overflow-hidden bg-primary/20 flex items-center justify-center shrink-0">
              {p.avatar ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                : <span className="font-bold text-primary">{(p.name || "?").charAt(0).toUpperCase()}</span>}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-semibold truncate">{p.name || "Set your name"}</span>
              <span className="block text-xs text-muted-foreground truncate">{p.account?.email ?? "Using without an account"}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Main">
          {/* Ride Together */}
          <div className="mx-2 mb-3 rounded-3xl bg-primary/10 border border-primary/25 p-3">
            <div className="flex items-center gap-2.5 mb-3">
              <span className="w-9 h-9 rounded-xl bg-primary/20 flex items-center justify-center"><Bike className="w-5 h-5 text-primary" /></span>
              <span>
                <span className="block font-display font-bold leading-tight">Ride Together</span>
                <span className="block text-xs text-muted-foreground">Your crew on one live map</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={go(p.onStartRide)} disabled={p.starting}
                className="h-11 rounded-full bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60">
                {p.starting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create group"}
              </button>
              <button onClick={go(p.onJoinRide)} className="h-11 rounded-full border border-border text-sm font-semibold flex items-center justify-center gap-1.5">
                <Users className="w-4 h-4" /> Join
              </button>
            </div>
            <MenuRow icon={<History className="w-5 h-5" />} label="Your rides" sub="Stats, sectors & Ride Wrapped" onClick={go(p.onHistory)} compact />
          </div>

          <p className="px-4 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your places</p>
          <MenuRow icon={<HomeIcon className="w-5 h-5" />} label="Home" sub={p.homeName ?? "Set your home"} onClick={go(p.onHome)} />
          <MenuRow icon={<Briefcase className="w-5 h-5" />} label="Work" sub={p.workName ?? "Set your work"} onClick={go(p.onWork)} />
          <MenuRow icon={<Star className="w-5 h-5" />} label="Saved" sub={p.savedCount ? `${p.savedCount} place${p.savedCount === 1 ? "" : "s"}` : "Star places to find them fast"} onClick={go(p.onSaved)} />

          <div className="my-2 mx-4 border-t border-border/60" />
          <MenuRow icon={<UserRound className="w-5 h-5" />} label="Your profile" onClick={go(p.onProfile)} />
          <MenuRow icon={<Share2 className="w-5 h-5" />} label="Share mapz" onClick={go(p.onShareApp)} />
          {canInstall && <MenuRow icon={<Download className="w-5 h-5" />} label="Install the app" onClick={go(() => { promptInstall(); })} />}
          {showApk && <MenuRow icon={<Download className="w-5 h-5" />} label="Get the Android app" onClick={go(() => { location.href = APK_DOWNLOAD_URL; })} />}
          {isAdmin && <MenuRow icon={<ShieldCheck className="w-5 h-5" />} label="Admin dashboard" onClick={go(p.onAdmin)} />}
          <MenuRow icon={p.account ? <LogOut className="w-5 h-5" /> : <LogIn className="w-5 h-5" />} label={p.account ? "Sign out" : "Sign in with Google"} onClick={go(p.onSignOut)} />
        </nav>

        <p className="px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 text-[11px] text-muted-foreground">
          Map data © OpenStreetMap contributors
        </p>
      </div>
    </div>
  );
}

function MenuRow({ icon, label, sub, onClick, compact }: { icon: React.ReactNode; label: string; sub?: string; onClick: () => void; compact?: boolean }) {
  return (
    <button onClick={onClick} className={cn("w-full flex items-center gap-3 px-3 text-left rounded-2xl active:bg-secondary/60 hover:bg-secondary/40", compact ? "mt-2 min-h-11 px-1" : "min-h-12 py-1.5")}>
      <span className="w-8 flex justify-center text-muted-foreground shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {sub && <span className="block text-xs text-muted-foreground truncate">{sub}</span>}
      </span>
    </button>
  );
}
