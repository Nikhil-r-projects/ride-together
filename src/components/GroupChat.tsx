import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { X, Send, ImageIcon, MapPin, Smile, MoreVertical } from "lucide-react";
import type { Rider } from "@/types";

interface Message {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  type: 'text' | 'location' | 'image' | 'system' | 'sos' | 'wait_for_me' | 'hazard' | 'command';
  timestamp: number;
  lat?: number | null;
  lng?: number | null;
  pending?: boolean;
}

interface GroupChatProps {
  riders: Rider[];
  currentUserId: string;
  groupName: string;
  onClose: () => void;
  onShareLocation: () => void;
  /** Live messages from the group. When omitted the chat runs in local demo mode. */
  messages?: Message[];
  onSend?: (content: string) => Promise<void>;
  /** "Go here" on a shared location: navigate to it */
  onGoTo?: (place: { lat: number; lng: number; label: string }) => void;
  className?: string;
}

const mockMessages: Message[] = [
  { id: "1", senderId: "system", senderName: "System", content: "Demo mode — messages stay on this phone. Start or join a ride to chat with your crew.", type: "system", timestamp: Date.now() },
];

const quickReplies = [
  "On my way! 🏍️",
  "Need a break soon",
  "All good here ✓",
  "Slowing down",
  "Watch out ahead!",
  "🔥",
];

export function GroupChat({
  riders,
  currentUserId,
  groupName,
  onClose,
  onShareLocation,
  messages: liveMessages,
  onSend,
  onGoTo,
  className
}: GroupChatProps) {
  const [localMessages, setLocalMessages] = useState<Message[]>(mockMessages);
  const [sending, setSending] = useState(false);
  const isLive = !!liveMessages && !!onSend;
  const messages = isLive ? liveMessages! : localMessages;
  const [inputValue, setInputValue] = useState("");
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!inputValue.trim() || sending) return;

    if (isLive) {
      setSending(true);
      try {
        await onSend!(inputValue.trim());
        setInputValue("");
        setShowQuickReplies(false);
      } catch (err) {
        console.error("Failed to send message", err);
      } finally {
        setSending(false);
      }
      return;
    }
    
    const newMessage: Message = {
      id: Date.now().toString(),
      senderId: currentUserId,
      senderName: "You",
      content: inputValue,
      type: "text",
      timestamp: Date.now()
    };
    
    setLocalMessages(prev => [...prev, newMessage]);
    setInputValue("");
    setShowQuickReplies(false);
  };

  const handleQuickReply = (reply: string) => {
    setInputValue(reply);
    setShowQuickReplies(false);
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const onlineRiders = riders.filter(r => r.stats.isOnline);

  return (
    <div className={cn(
      "fixed inset-0 z-50 bg-background flex flex-col animate-fade-in",
      className
    )}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border safe-area-top">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-5 h-5" />
          </Button>
          <div>
            <h2 className="font-display font-semibold">{groupName}</h2>
            <p className="text-xs text-muted-foreground">
              {onlineRiders.length} {onlineRiders.length === 1 ? "rider" : "riders"} online
            </p>
          </div>
        </div>
        <Button variant="ghost" size="icon">
          <MoreVertical className="w-5 h-5" />
        </Button>
      </div>

      {/* Online riders */}
      <div className="px-4 py-2 border-b border-border/50 flex gap-2 overflow-x-auto scrollbar-hide">
        {onlineRiders.map(rider => (
          <div key={rider.id} className="flex flex-col items-center shrink-0">
            <div className={cn(
              "w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold",
              rider.id === currentUserId 
                ? "bg-primary text-primary-foreground" 
                : "bg-secondary text-foreground"
            )}>
              {rider.name.charAt(0)}
            </div>
            <span className="text-xs text-muted-foreground mt-1 max-w-[50px] truncate">
              {rider.id === currentUserId ? "You" : rider.name}
            </span>
          </div>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-8">No messages yet — say hi to the group 👋</p>
        )}
        {messages.map(message => (
          <MessageBubble
            key={message.id}
            message={message}
            isOwn={message.senderId === currentUserId}
            formatTime={formatTime}
            onGoTo={onGoTo}
          />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick replies */}
      {showQuickReplies && (
        <div className="px-4 py-2 border-t border-border/50 flex gap-2 overflow-x-auto scrollbar-hide animate-fade-in">
          {quickReplies.map((reply, index) => (
            <button
              key={index}
              onClick={() => handleQuickReply(reply)}
              className="shrink-0 px-3 py-1.5 rounded-full bg-secondary text-sm hover:bg-secondary/80 transition-colors"
            >
              {reply}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="px-4 py-3 border-t border-border safe-area-bottom">
        <div className="flex items-center gap-2">
          <Button 
            variant="ghost" 
            size="icon"
            onClick={() => setShowQuickReplies(!showQuickReplies)}
          >
            <Smile className="w-5 h-5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onShareLocation}>
            <MapPin className="w-5 h-5" />
          </Button>
          <Input
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Type a message..."
            className="flex-1"
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          />
          <Button 
            variant="glow" 
            size="icon"
            onClick={handleSend}
            disabled={!inputValue.trim() || sending}
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  isOwn,
  formatTime,
  onGoTo,
}: {
  message: Message;
  isOwn: boolean;
  formatTime: (timestamp: number) => string;
  onGoTo?: (place: { lat: number; lng: number; label: string }) => void;
}) {
  if (message.type === 'hazard' || message.type === 'command') {
    const isCmd = message.type === 'command';
    return (
      <div className={cn(
        "mx-auto max-w-[90%] text-center rounded-xl px-4 py-2 border",
        isCmd ? "bg-primary/15 border-primary/40" : "bg-warning/15 border-warning/40"
      )}>
        <p className="text-sm font-semibold">{isCmd ? "📣 " : "⚠️ "}{message.senderName}: {message.content}</p>
        <p className="text-[10px] opacity-70">{formatTime(message.timestamp)}</p>
      </div>
    );
  }

  if (message.type === 'sos' || message.type === 'wait_for_me') {
    const isSos = message.type === 'sos';
    return (
      <div className={cn(
        "mx-auto max-w-[90%] text-center rounded-xl px-4 py-2 border",
        isSos ? "bg-destructive/15 border-destructive/40 text-destructive" : "bg-warning/15 border-warning/40"
      )}>
        <p className="text-sm font-semibold">{isSos ? "🚨" : "✋"} {message.senderName}: {message.content}</p>
        <p className="text-[10px] opacity-70">{formatTime(message.timestamp)}</p>
      </div>
    );
  }

  if (message.type === 'system') {
    return (
      <div className="text-center">
        <span className="inline-block max-w-[85%] text-xs text-muted-foreground bg-secondary/50 px-3 py-1.5 rounded-xl">
          {message.content}
        </span>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1", isOwn ? "items-end" : "items-start")}>
      {!isOwn && (
        <span className="text-xs text-muted-foreground ml-3">
          {message.senderName}
        </span>
      )}
      <div className={cn(
        "max-w-[80%] px-4 py-2 rounded-2xl",
        isOwn 
          ? "bg-primary text-primary-foreground rounded-br-md" 
          : "bg-secondary text-foreground rounded-bl-md",
        message.type === 'location' && "bg-accent/20 border border-accent/30"
      )}>
        <p className="text-sm break-words">{message.type === 'location' && onGoTo ? message.content.replace(/https:\/\/(www\.)?(maps\.)?google\.com\S*/g, "").replace(/:\s*$/, "") : message.content}</p>
        {message.type === 'location' && message.lat != null && message.lng != null && onGoTo && (
          <button
            onClick={() => onGoTo({ lat: message.lat!, lng: message.lng!, label: isOwn ? "Shared place" : `${message.senderName}'s pin` })}
            className="mt-2 w-full rounded-lg bg-primary text-primary-foreground text-xs font-bold py-1.5 active:scale-95 transition"
          >
            Go here
          </button>
        )}
      </div>
      <span className="text-[10px] text-muted-foreground mx-3">
        {message.pending ? "⏳ sends when you have signal" : formatTime(message.timestamp)}
      </span>
    </div>
  );
}
