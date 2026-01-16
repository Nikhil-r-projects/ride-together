import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Mic, MicOff, Volume2, VolumeX, Radio } from "lucide-react";
import type { Rider } from "@/types";

interface VoiceChatProps {
  riders: Rider[];
  currentUserId: string;
  className?: string;
}

export function VoiceChat({ riders, currentUserId, className }: VoiceChatProps) {
  const [isMuted, setIsMuted] = useState(false);
  const [isPushToTalk, setIsPushToTalk] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingRiders, setSpeakingRiders] = useState<string[]>([]);

  // Simulate random riders speaking
  useEffect(() => {
    const interval = setInterval(() => {
      const onlineRiders = riders.filter(r => r.stats.isOnline && r.id !== currentUserId);
      if (onlineRiders.length > 0 && Math.random() > 0.7) {
        const randomRider = onlineRiders[Math.floor(Math.random() * onlineRiders.length)];
        setSpeakingRiders([randomRider.id]);
        setTimeout(() => setSpeakingRiders([]), 2000);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [riders, currentUserId]);

  const handlePushToTalkStart = () => {
    if (!isMuted) {
      setIsSpeaking(true);
    }
  };

  const handlePushToTalkEnd = () => {
    setIsSpeaking(false);
  };

  const activeSpeakers = riders.filter(r => speakingRiders.includes(r.id) || (r.id === currentUserId && isSpeaking));

  return (
    <div className={cn("glass-card p-3", className)}>
      {/* Active speakers indicator */}
      <div className="flex items-center gap-2 mb-3">
        <Radio className={cn(
          "w-4 h-4",
          activeSpeakers.length > 0 ? "text-success animate-pulse" : "text-muted-foreground"
        )} />
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {activeSpeakers.length > 0 
            ? `${activeSpeakers.map(r => r.name).join(', ')} speaking...`
            : 'Voice Channel Active'
          }
        </span>
      </div>

      {/* Speaking riders avatars */}
      {activeSpeakers.length > 0 && (
        <div className="flex items-center gap-2 mb-3 animate-fade-in">
          {activeSpeakers.map(rider => (
            <div key={rider.id} className="relative">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-xs font-bold">
                {rider.name.charAt(0)}
              </div>
              <div className="absolute inset-0 rounded-full border-2 border-success animate-ping" />
            </div>
          ))}
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center justify-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsMuted(!isMuted)}
          className={cn(isMuted && "text-destructive")}
        >
          {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </Button>

        <Button
          variant={isSpeaking ? "glow" : "secondary"}
          size="lg"
          onMouseDown={handlePushToTalkStart}
          onMouseUp={handlePushToTalkEnd}
          onTouchStart={handlePushToTalkStart}
          onTouchEnd={handlePushToTalkEnd}
          className={cn(
            "rounded-full w-14 h-14 relative",
            isSpeaking && "ring-2 ring-primary ring-offset-2 ring-offset-background"
          )}
          disabled={isMuted}
        >
          {isSpeaking ? (
            <>
              <Mic className="w-6 h-6" />
              <div className="absolute inset-0 rounded-full bg-primary/20 animate-ping" />
            </>
          ) : (
            <Mic className="w-6 h-6" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsPushToTalk(!isPushToTalk)}
          className={cn(isPushToTalk && "text-primary")}
        >
          <MicOff className="w-5 h-5" />
        </Button>
      </div>

      <p className="text-center text-xs text-muted-foreground mt-2">
        {isMuted ? 'Muted' : 'Hold to speak'}
      </p>
    </div>
  );
}
