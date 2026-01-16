import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Users, 
  MapPin, 
  Navigation, 
  Shield, 
  Zap, 
  ChevronRight,
  Bike
} from "lucide-react";

const Index = () => {
  const [groupCode, setGroupCode] = useState("");

  const handleCreateGroup = () => {
    window.location.href = "/session";
  };

  const handleJoinGroup = () => {
    if (groupCode.trim()) {
      window.location.href = "/session";
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Hero Section */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        {/* Logo */}
        <div className="mb-8 animate-scale-in">
          <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-[0_0_40px_hsl(25,95%,53%,0.3)]">
            <Bike className="w-12 h-12 text-primary-foreground" />
          </div>
        </div>

        {/* Title */}
        <h1 className="text-4xl md:text-5xl font-display font-bold text-center mb-4 animate-fade-in">
          <span className="text-gradient">Ride Together</span>
          <br />
          <span className="text-foreground">Stay Connected</span>
        </h1>

        <p className="text-muted-foreground text-center max-w-md mb-12 animate-fade-in" style={{ animationDelay: '100ms' }}>
          Track your group in real-time. Share routes, monitor speeds, and never lose a rider again.
        </p>

        {/* Action Cards */}
        <div className="w-full max-w-md space-y-4 animate-slide-up" style={{ animationDelay: '200ms' }}>
          {/* Create Group */}
          <div className="glass-card p-6">
            <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              Create a Ride
            </h2>
            <Button 
              variant="glow" 
              size="lg" 
              className="w-full"
              onClick={handleCreateGroup}
            >
              Start New Group
              <ChevronRight className="w-5 h-5" />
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
                onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
                className="font-mono text-lg tracking-widest uppercase"
                maxLength={6}
              />
              <Button 
                variant="outline" 
                size="lg"
                onClick={handleJoinGroup}
                disabled={!groupCode.trim()}
              >
                Join
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Features */}
      <div className="px-6 py-8 border-t border-border/50">
        <div className="max-w-md mx-auto grid grid-cols-3 gap-4">
          <FeatureItem 
            icon={<Navigation className="w-5 h-5" />}
            label="Live Tracking"
          />
          <FeatureItem 
            icon={<Shield className="w-5 h-5" />}
            label="SOS Alerts"
          />
          <FeatureItem 
            icon={<Zap className="w-5 h-5" />}
            label="Speed Sync"
          />
        </div>
      </div>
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
