import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Rider } from "@/types";

export type MessageType = "text" | "location" | "system" | "sos" | "wait_for_me" | "hazard" | "command";

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  type: MessageType;
  lat?: number | null;
  lng?: number | null;
  timestamp: number;
  /** written while offline — will be sent when the phone is back online */
  pending?: boolean;
}

interface Options {
  groupId: string | null;
  currentRiderId: string | null;
  riders: Rider[];
  enabled: boolean;
  /** called for every new message sent by *another* rider (alerts, hazards, commands, chat) */
  onAlert?: (msg: ChatMessage) => void;
}

interface DbMessage {
  id: string;
  rider_id: string | null;
  type: string;
  content: string;
  lat: number | null;
  lng: number | null;
  created_at: string;
}

export function useGroupMessages({ groupId, currentRiderId, riders, enabled, onAlert }: Options) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const ridersRef = useRef(riders);
  ridersRef.current = riders;
  const onAlertRef = useRef(onAlert);
  const seenRef = useRef(new Set<string>());
  const lastAtRef = useRef<number | null>(null);
  onAlertRef.current = onAlert;

  const toChat = useCallback((m: DbMessage): ChatMessage => {
    const rider = ridersRef.current.find(r => r.id === m.rider_id);
    return {
      id: m.id,
      senderId: m.rider_id || "system",
      senderName: m.rider_id ? rider?.name || "Rider" : "System",
      content: m.content,
      type: m.type as MessageType,
      lat: m.lat,
      lng: m.lng,
      timestamp: new Date(m.created_at).getTime(),
    };
  }, []);

  useEffect(() => {
    if (!enabled || !groupId) return;
    let cancelled = false;

    supabase
      .from("messages")
      .select("id, rider_id, type, content, lat, lng, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }) => {
        if (!cancelled && data) {
          const list = data.reverse().map(toChat);
          list.forEach(m => seenRef.current.add(m.id));
          if (list.length) lastAtRef.current = list[list.length - 1].timestamp;
          setMessages(list);
        }
      });

    // one path for realtime and polling: each message is shown and alerted exactly once
    const deliver = (msg: ChatMessage) => {
      if (seenRef.current.has(msg.id)) return;
      seenRef.current.add(msg.id);
      if (!lastAtRef.current || msg.timestamp > lastAtRef.current) lastAtRef.current = msg.timestamp;
      setMessages(prev => (prev.some(p => p.id === msg.id) ? prev : [...prev, msg]));
      if (msg.senderId !== currentRiderId) {
        setUnread(n => n + 1);
        onAlertRef.current?.(msg);
      }
    };

    const channel = supabase
      .channel(`group-messages-${groupId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `group_id=eq.${groupId}` },
        (payload) => deliver(toChat(payload.new as DbMessage))
      )
      .subscribe();

    // Safety net: realtime can silently drop on mobile networks / sleeping phones.
    // Every 4 s ask for anything newer than the last message we have.
    const poll = setInterval(async () => {
      if (cancelled || document.visibilityState !== "visible" || !navigator.onLine) return;
      const since = new Date((lastAtRef.current ?? Date.now() - 60_000) - 1).toISOString();
      const { data } = await supabase
        .from("messages")
        .select("id, rider_id, type, content, lat, lng, created_at")
        .eq("group_id", groupId)
        .gt("created_at", since)
        .order("created_at", { ascending: true })
        .limit(50);
      if (cancelled || !data?.length) return;
      for (const row of data as DbMessage[]) deliver(toChat(row));
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [enabled, groupId, currentRiderId, toChat]);

  // Re-resolve sender names once rider list loads
  useEffect(() => {
    setMessages(prev =>
      prev.map(m => {
        if (m.senderId === "system") return m;
        const r = riders.find(x => x.id === m.senderId);
        return r && r.name !== m.senderName ? { ...m, senderName: r.name } : m;
      })
    );
  }, [riders]);

  // ---- Outbox: messages written with no signal are kept on the phone and sent when it's back
  const outboxKey = groupId ? `ride-together:outbox:${groupId}` : null;
  type Outgoing = { tempId: string; type: MessageType; content: string; lat: number | null; lng: number | null; at: number };
  const readOutbox = useCallback((): Outgoing[] => {
    try { return outboxKey ? JSON.parse(localStorage.getItem(outboxKey) || "[]") : []; } catch { return []; }
  }, [outboxKey]);
  const writeOutbox = useCallback((list: Outgoing[]) => {
    try { if (outboxKey) localStorage.setItem(outboxKey, JSON.stringify(list.slice(-100))); } catch { /* full */ }
  }, [outboxKey]);

  const insert = useCallback(async (o: Outgoing) => {
    const { data, error } = await supabase
      .from("messages")
      .insert({ group_id: groupId!, rider_id: currentRiderId!, type: o.type, content: o.content.slice(0, 1000), lat: o.lat, lng: o.lng })
      .select("id, rider_id, type, content, lat, lng, created_at")
      .single();
    if (error) throw new Error(error.message);
    const msg = toChat(data as DbMessage);
    seenRef.current.add(msg.id);
    if (!lastAtRef.current || msg.timestamp > lastAtRef.current) lastAtRef.current = msg.timestamp;
    setMessages(prev => [...prev.filter(p => p.id !== o.tempId && p.id !== msg.id), msg]);
  }, [groupId, currentRiderId, toChat]);

  const flushing = useRef(false);
  const flushOutbox = useCallback(async () => {
    if (flushing.current || !navigator.onLine || !groupId || !currentRiderId) return;
    flushing.current = true;
    try {
      let list = readOutbox();
      while (list.length) {
        await insert(list[0]);
        list = list.slice(1);
        writeOutbox(list);
      }
    } catch { /* still offline — try later */ } finally { flushing.current = false; }
  }, [groupId, currentRiderId, readOutbox, writeOutbox, insert]);

  // show queued messages after a reload, and send them as soon as we're online
  useEffect(() => {
    if (!enabled || !groupId || !currentRiderId) return;
    const queued = readOutbox();
    if (queued.length) {
      setMessages(prev => [...prev, ...queued.filter(q => !prev.some(p => p.id === q.tempId)).map(q => ({
        id: q.tempId, senderId: currentRiderId, senderName: "You", content: q.content, type: q.type, lat: q.lat, lng: q.lng, timestamp: q.at, pending: true,
      }))]);
    }
    void flushOutbox();
    const t = setInterval(() => void flushOutbox(), 5000);
    window.addEventListener("online", flushOutbox);
    return () => { clearInterval(t); window.removeEventListener("online", flushOutbox); };
  }, [enabled, groupId, currentRiderId, readOutbox, flushOutbox]);

  const send = useCallback(
    async (content: string, type: MessageType = "text", coords?: { lat: number; lng: number } | null) => {
      if (!groupId || !currentRiderId) throw new Error("Not in a live ride");
      const o: Outgoing = { tempId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type, content, lat: coords?.lat ?? null, lng: coords?.lng ?? null, at: Date.now() };
      try {
        if (!navigator.onLine) throw new Error("offline");
        await insert(o);
      } catch (err) {
        // no signal (or a network blip): keep it and send it later instead of losing it
        const offlineish = !navigator.onLine || /fetch|network|offline|Failed/i.test((err as Error).message);
        if (!offlineish) throw err;
        writeOutbox([...readOutbox(), o]);
        setMessages(prev => [...prev, { id: o.tempId, senderId: currentRiderId, senderName: "You", content, type, lat: o.lat, lng: o.lng, timestamp: o.at, pending: true }]);
      }
    },
    [groupId, currentRiderId, insert, readOutbox, writeOutbox]
  );

  const markRead = useCallback(() => setUnread(0), []);

  return { messages, send, unread, markRead };
}
