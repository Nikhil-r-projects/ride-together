import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { createGroup, joinGroup } from "@/lib/groupApi";
import { getSavedRiderName, saveRiderName } from "@/lib/riderAuth";
import { getCurrentRide, setCurrentRide } from "@/lib/currentRide";
import { useInstallPrompt, promptInstall } from "@/lib/pwa";
import { useAuthProviders, useAccount, signInWithGoogle, signOut } from "@/lib/authProviders";
import { RideHistory } from "@/components/RideHistory";
import { 
  Loader2,
  User,
  PlayCircle,
  Download,
  History,
  Radio,
  Trophy,
  Sparkles,

  Users, 
  MapPin, 
  Navigation, 
  Shield, 
  Zap, 
  ChevronRight,
  Bike
} from "lucide-react";

const Index = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [groupCode, setGroupCode] = useState("");
  const [riderName, setRiderName] = useState(getSavedRiderName());
  const [rideName, setRideName] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const providers = useAuthProviders();
  const { account, name: accountName, avatar } = useAccount();
  const [googleBusy, setGoogleBusy] = useState(false);

  // first Google sign-in: use their Google name if they haven't typed one
  useEffect(() => {
    if (accountName && !riderName.trim()) setRiderName(accountName.split(" ")[0].slice(0, 30));
  }, [accountName]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGoogle = async () => {
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      setGoogleBusy(false);
      toast({ title: "Google sign-in failed", description: e instanceof Error ? e.message : "Try again", variant: "destructive" });
    }
  };
  const { canInstall } = useInstallPrompt();
  const [activeRide, setActiveRide] = useState<{ groupId: string | null; name: string } | null>(null);

  // A ride still recording (app was closed mid-ride) → offer to jump back in
  // In a ride? Go straight back to it — leaving is done from the ride's Profile screen
  useEffect(() => {
    const current = getCurrentRide();
    if (current) navigate(`/session?groupId=${current.groupId}`, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("ride-together:active-ride");
      if (raw) {
        const r = JSON.parse(raw);
        if (r?.meta && Date.now() - r.startedAt < 24 * 3600 * 1000) setActiveRide({ groupId: r.meta.groupId ?? null, name: r.meta.name || "Your ride" });
      }
    } catch { /* ignore */ }
  }, []);

  const requireName = () => {
    const name = riderName.trim();
    if (!name) {
      toast({ title: "Enter your name first", description: "So the group knows who you are." });
      return null;
    }
    saveRiderName(name);
    return name;
  };

  const handleCreateGroup = async () => {
    const name = requireName();
    if (!name) return;
    setBusy("create");
    try {
      const { groupId, code } = await createGroup(rideName || `${name}'s Ride`, name);
      setCurrentRide({ groupId, code });
      navigate(`/session?groupId=${groupId}`, { replace: true });
    } catch (err) {
      toast({ title: "Couldn't create ride", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const handleJoinGroup = async () => {
    const name = requireName();
    if (!name || groupCode.trim().length < 4) return;
    setBusy("join");
    try {
      const { groupId } = await joinGroup(groupCode, name);
      setCurrentRide({ groupId });
      navigate(`/session?groupId=${groupId}`, { replace: true });
    } catch (err) {
      toast({ title: "Couldn't join ride", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Hero Section */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        {/* Logo */}
        <div className="mb-8 animate-scale-in">
          <img src="/logo.svg" alt="Ride Together" width={96} height={96} className="w-24 h-24 drop-shadow-[0_0_30px_hsl(25,95%,53%,0.35)]" />
        </div>

        {/* Title */}
        <h1 className="text-4xl md:text-5xl font-display font-bold text-center mb-4 animate-fade-in">
          <span className="text-gradient">Ride Together</span>
          <br />
          <span className="text-foreground">Never lose your crew</span>
        </h1>

        <p className="text-muted-foreground text-center max-w-md mb-12 animate-fade-in" style={{ animationDelay: '100ms' }}>
          Live map for your whole group, Google-style navigation, SOS in one tap — and F1-style sector times with Ride Wrapped when you're done.
        </p>

        {/* Action Cards */}
        <div className="w-full max-w-md space-y-4 animate-slide-up" style={{ animationDelay: '200ms' }}>
          {activeRide && (
            <button
              onClick={() => navigate(activeRide.groupId ? `/session?groupId=${activeRide.groupId}` : "/session")}
              className="w-full glass-card p-4 flex items-center gap-3 border border-destructive/40 text-left active:scale-[0.99] transition-transform"
            >
              <span className="w-3 h-3 rounded-full bg-destructive animate-pulse shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold">Ride in progress</p>
                <p className="text-xs text-muted-foreground truncate">{activeRide.name} — tap to resume recording</p>
              </div>
              <ChevronRight className="w-5 h-5 text-muted-foreground" />
            </button>
          )}

          {/* Account */}
          {account ? (
            <div className="glass-card p-3 flex items-center gap-3">
              {avatar ? (
                <img src={avatar} alt="" referrerPolicy="no-referrer" className="w-9 h-9 rounded-full" />
              ) : (
                <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center"><User className="w-4 h-4 text-primary" /></div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{accountName || account.email}</p>
                <p className="text-[11px] text-muted-foreground truncate">Signed in with Google · rides saved to your account</p>
              </div>
              <button onClick={() => signOut()} className="text-xs text-muted-foreground underline shrink-0">Sign out</button>
            </div>
          ) : providers.google ? (
            <button
              onClick={handleGoogle}
              disabled={googleBusy}
              className="w-full h-12 rounded-xl bg-white text-[#1f1f1f] font-semibold flex items-center justify-center gap-3 shadow-lg active:scale-[0.98] transition disabled:opacity-70"
            >
              {googleBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden="true">
                  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
                  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
                </svg>
              )}
              Continue with Google
            </button>
          ) : null}
          {!account && providers.google && providers.guest && (
            <p className="text-center text-[11px] text-muted-foreground -mt-2">or just type your name and ride as a guest</p>
          )}

          {/* Rider name */}
          <div className="glass-card p-4 flex items-center gap-3">
            <User className="w-5 h-5 text-primary shrink-0" />
            <Input
              placeholder="Your name"
              value={riderName}
              onChange={(e) => setRiderName(e.target.value)}
              maxLength={30}
              aria-label="Your name"
            />
          </div>

          {/* Create Group */}
          <div className="glass-card p-6">
            <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              Create a Ride
            </h2>
            <Input
              placeholder="Ride name (optional)"
              value={rideName}
              onChange={(e) => setRideName(e.target.value)}
              maxLength={40}
              className="mb-3"
              aria-label="Ride name"
            />
            <Button 
              variant="glow" 
              size="lg" 
              className="w-full"
              onClick={handleCreateGroup}
              disabled={busy !== null}
            >
              {busy === "create" ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Start New Group<ChevronRight className="w-5 h-5" /></>}
            </Button>
          </div>

          {/* Join Group */}
          <div className="glass-card p-6">
            <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-accent" />
              Join a Ride
            </h2>
            <div className="flex gap-3">
              <Input
                placeholder="Enter group code"
                value={groupCode}
                onChange={(e) => setGroupCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                onKeyDown={(e) => e.key === "Enter" && handleJoinGroup()}
                aria-label="Group code"
                className="font-mono text-lg tracking-widest uppercase"
              />
              <Button 
                variant="outline" 
                size="lg"
                onClick={handleJoinGroup}
                disabled={groupCode.trim().length < 4 || busy !== null}
              >
                {busy === "join" ? <Loader2 className="w-5 h-5 animate-spin" /> : "Join"}
              </Button>
            </div>
          </div>

          <button
            onClick={() => navigate("/session")}
            className="w-full flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors py-2"
          >
            <PlayCircle className="w-4 h-4" />
            Try the demo without an account
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => setShowHistory(true)} className="glass-card h-12 flex items-center justify-center gap-2 text-sm font-medium active:scale-[0.98] transition-transform">
              <History className="w-4 h-4 text-primary" /> Your rides
            </button>
            {canInstall ? (
              <button onClick={() => promptInstall()} className="glass-card h-12 flex items-center justify-center gap-2 text-sm font-medium active:scale-[0.98] transition-transform">
                <Download className="w-4 h-4 text-primary" /> Install app
              </button>
            ) : (
              <button onClick={() => navigate("/session")} className="glass-card h-12 flex items-center justify-center gap-2 text-sm font-medium active:scale-[0.98] transition-transform">
                <MapPin className="w-4 h-4 text-primary" /> Open map
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Features */}
      <div className="px-6 py-8 border-t border-border/50">
        <div className="max-w-md mx-auto grid grid-cols-3 gap-4">
          <FeatureItem icon={<Radio className="w-5 h-5" />} label="Live group map" />
          <FeatureItem icon={<Navigation className="w-5 h-5" />} label="Voice turn-by-turn" />
          <FeatureItem icon={<Shield className="w-5 h-5" />} label="SOS & wait alerts" />
          <FeatureItem icon={<Trophy className="w-5 h-5" />} label="F1 sector times" />
          <FeatureItem icon={<Sparkles className="w-5 h-5" />} label="Ride Wrapped" />
          <FeatureItem icon={<Zap className="w-5 h-5" />} label="Works offline" />
        </div>
        <p className="text-center text-[11px] text-muted-foreground mt-6">Free · no sign-up · your location is shared only with your ride</p>
          {/android/i.test(navigator.userAgent) && !/RideTogetherApp/.test(navigator.userAgent) && !document.referrer.startsWith("android-app://") && (
            <p className="text-center mt-2"><a href="/RideTogether.apk" download className="text-xs text-primary underline">Get the Android app (APK)</a></p>
          )}
          <p className="hidden"></p>
      </div>
      {showHistory && <RideHistory onClose={() => setShowHistory(false)} />}
    </div>
  );
};

function FeatureItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="text-center">
      <div className="w-12 h-12 mx-auto rounded-xl bg-secondary flex items-center justify-center text-primary mb-2">
        {icon}
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

export default Index;
