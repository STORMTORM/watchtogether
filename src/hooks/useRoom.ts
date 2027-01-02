import { queryKeys } from "@/hooks/queryKeys";
import { useIdentity } from "@/hooks/useIdentity";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  fetchOlderRoomMessages,
  fetchRoomDetails,
  markRoomChatRead,
  sendRoomMessage as persistRoomMessage,
  subscribeToRoomRealtime,
} from "@/services/roomService";
import type {
  MediaDownloadStatusPayload,
  ParticipantRole,
  PlaybackCommandPayload,
  PresenceState,
  ReadReceiptPayload,
  RoomChatMessage,
  RoomUpdatedPayload,
  TypingPayload,
} from "@/types/room";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

export function useRoom(
  roomId: string | undefined,
  onPlaybackCommand?: (payload: PlaybackCommandPayload) => void,
  onRoomEnded?: () => void,
  onBecameHost?: () => void,
  justJoined?: boolean
) {
  const { guestId, username } = useIdentity();
  const [onlineGuestIds, setOnlineGuestIds] = useState<string[]>([]);
  const [presenceMembers, setPresenceMembers] = useState<PresenceState[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<string>("DISCONNECTED");
  const [liveMessages, setLiveMessages] = useState<RoomChatMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<RoomChatMessage[]>([]);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [hasReachedStart, setHasReachedStart] = useState(false);
  const [liveReceipts, setLiveReceipts] = useState<
    Record<string, { displayName: string; lastReadAt: string }>
  >({});
  const [typingUsersMap, setTypingUsersMap] = useState<Record<string, string>>(
    {}
  );
  const [memberMediaStatuses, setMemberMediaStatuses] = useState<
    Record<string, Record<string, MediaDownloadStatusPayload>>
  >({});
  const justJoinedRef = useRef(Boolean(justJoined));
  const recentlyLeftGuestIdsRef = useRef<Map<string, number>>(new Map());
  const typingTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const pendingLeaveTimersRef = useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());
  const hasSyncedPresenceRef = useRef(false);
  const onlineGuestIdsRef = useRef<Set<string>>(new Set());
  const lastMarkedReadAtRef = useRef<number>(0);
  const lastReadPersistAtRef = useRef<number>(0);
  const lastTypingSentAtRef = useRef<number>(0);
  const wasTypingRef = useRef<boolean>(false);
  const tempMsgSeqRef = useRef<number>(0);

  const commandCallbackRef = useRef(onPlaybackCommand);
  useEffect(() => {
    commandCallbackRef.current = onPlaybackCommand;
  }, [onPlaybackCommand]);

  const roomEndedCallbackRef = useRef(onRoomEnded);
  useEffect(() => {
    roomEndedCallbackRef.current = onRoomEnded;
  }, [onRoomEnded]);

  const becameHostCallbackRef = useRef(onBecameHost);
  useEffect(() => {
    becameHostCallbackRef.current = onBecameHost;
  }, [onBecameHost]);

  const sendCommandRef = useRef<
    ((payload: PlaybackCommandPayload) => Promise<void>) | null
  >(null);
  const sendChatRef = useRef<
    ((message: RoomChatMessage) => Promise<void>) | null
  >(null);
  const sendReadReceiptRef = useRef<
    ((payload: ReadReceiptPayload) => Promise<void>) | null
  >(null);
  const sendTypingRef = useRef<
    ((payload: TypingPayload) => Promise<void>) | null
  >(null);
  const sendMediaStatusRef = useRef<
    ((payload: MediaDownloadStatusPayload) => Promise<void>) | null
  >(null);
  const sendRoomUpdatedRef = useRef<
    ((payload: RoomUpdatedPayload) => Promise<void>) | null
  >(null);

  const query = useQuery({
    queryKey: queryKeys.roomDetails(roomId ?? ""),
    queryFn: () => fetchRoomDetails(roomId!),
    enabled: Boolean(roomId) && isSupabaseConfigured && Boolean(guestId),
  });

  const refetchRoom = query.refetch;
  const refetchRef = useRef(refetchRoom);
  useEffect(() => {
    refetchRef.current = refetchRoom;
  }, [refetchRoom]);

  const room = query.data?.room ?? null;
  const participants = query.data?.participants ?? [];
  const roomMedia = query.data?.media ?? [];
  const currentParticipant = participants.find((p) => p.guest_id === guestId);
  const isHost = Boolean(room && guestId && room.host_guest_id === guestId);
  const isRoomLoaded = Boolean(room);
  const initialRole: ParticipantRole =
    room && guestId && room.host_guest_id === guestId ? "host" : "participant";
  const initialRoleRef = useRef(initialRole);
  useEffect(() => {
    initialRoleRef.current = initialRole;
  }, [initialRole]);
  const isLoadingOlderRef = useRef(false);

  const appendMessage = useCallback((msg: RoomChatMessage) => {
    setLiveMessages((prev) => {
      if (prev.some((existing) => existing.id === msg.id)) {
        return prev;
      }
      return [...prev.slice(-199), msg];
    });
  }, []);

  const serverMessages = query.data?.messages;
  const chatMessages = useMemo(() => {
    if (
      (!serverMessages || serverMessages.length === 0) &&
      olderMessages.length === 0
    ) {
      return liveMessages;
    }
    const seen = new Set<string>();
    const merged: { msg: RoomChatMessage; order: number }[] = [];
    let idx = 0;
    for (const msg of liveMessages) {
      if (!seen.has(msg.id)) {
        seen.add(msg.id);
        merged.push({ msg, order: idx++ });
      }
    }
    for (const msg of serverMessages ?? []) {
      if (!seen.has(msg.id)) {
        seen.add(msg.id);
        merged.push({ msg, order: idx++ });
      }
    }
    for (const msg of olderMessages) {
      if (!seen.has(msg.id)) {
        seen.add(msg.id);
        merged.push({ msg, order: idx++ });
      }
    }
    merged.sort((a, b) => {
      const diff = Date.parse(a.msg.sentAt) - Date.parse(b.msg.sentAt);
      if (!Number.isNaN(diff) && diff !== 0) return diff;
      return a.order - b.order;
    });
    return merged.map((entry) => entry.msg);
  }, [serverMessages, olderMessages, liveMessages]);

  const hasMoreMessages =
    !hasReachedStart &&
    ((serverMessages?.length ?? 0) >= 100 || olderMessages.length > 0);

  const oldestPersistedSentAt = useMemo(() => {
    for (const msg of chatMessages) {
      if (msg.kind === "chat" && !msg.id.startsWith("temp-")) {
        return msg.sentAt;
      }
    }
    return null;
  }, [chatMessages]);

  const loadOlderMessages = useCallback(async () => {
    if (
      !roomId ||
      !oldestPersistedSentAt ||
      hasReachedStart ||
      !hasMoreMessages ||
      isLoadingOlderRef.current
    ) {
      return;
    }
    isLoadingOlderRef.current = true;
    setIsLoadingOlder(true);
    try {
      const page = await fetchOlderRoomMessages(
        roomId,
        oldestPersistedSentAt,
        50
      );
      if (page.length < 50) {
        setHasReachedStart(true);
      }
      if (page.length > 0) {
        setOlderMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const unique = page.filter((m) => !existingIds.has(m.id));
          if (unique.length === 0) return prev;
          return [...unique, ...prev];
        });
      }
    } catch {
      // Ignore transient pagination errors; user can scroll again to retry
    } finally {
      isLoadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  }, [roomId, oldestPersistedSentAt, hasReachedStart, hasMoreMessages]);

  const serverParticipants = query.data?.participants;
  const readReceipts = useMemo(() => {
    const merged: Record<string, { displayName: string; lastReadAt: string }> =
      {};
    for (const p of serverParticipants ?? []) {
      if (p.last_read_at) {
        merged[p.guest_id] = {
          displayName: p.display_name,
          lastReadAt: p.last_read_at,
        };
      }
    }
    for (const [id, receipt] of Object.entries(liveReceipts)) {
      const existing = merged[id];
      if (
        !existing ||
        Date.parse(receipt.lastReadAt) >= Date.parse(existing.lastReadAt)
      ) {
        merged[id] = receipt;
      }
    }
    return merged;
  }, [serverParticipants, liveReceipts]);

  const typingUsers = useMemo(
    () =>
      Object.entries(typingUsersMap).map(([id, displayName]) => ({
        guestId: id,
        displayName,
      })),
    [typingUsersMap]
  );

  const clearTypingUser = useCallback((id: string) => {
    const existingTimer = typingTimeoutsRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingTimeoutsRef.current.delete(id);
    }
    setTypingUsersMap((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  useEffect(() => {
    const timers = typingTimeoutsRef.current;
    const leaveTimers = pendingLeaveTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      for (const timer of leaveTimers.values()) {
        clearTimeout(timer);
      }
      leaveTimers.clear();
    };
  }, []);

  // Reconcile room state if DB already reports status = 'ended' (e.g. after reconnect)
  useEffect(() => {
    if (room?.status === "ended") {
      roomEndedCallbackRef.current?.();
    }
  }, [room?.status]);

  // Refetch room details when app returns from background while in a room
  useEffect(() => {
    if (!roomId || !isRoomLoaded) return;
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next === "active") {
        void refetchRef.current();
      }
    });
    return () => sub.remove();
  }, [roomId, isRoomLoaded]);

  useEffect(() => {
    if (
      !roomId ||
      !guestId ||
      !username ||
      !isSupabaseConfigured ||
      !isRoomLoaded
    ) {
      return;
    }

    const sub = subscribeToRoomRealtime(
      roomId,
      {
        guestId,
        displayName: username,
        role: initialRoleRef.current,
        onlineAt: new Date().toISOString(),
        justJoined: justJoinedRef.current,
      },
      {
        onPlaybackCommand: (payload) => {
          commandCallbackRef.current?.(payload);
        },
        onChatMessage: (message) => {
          appendMessage(message);
          if (message.senderGuestId) {
            clearTypingUser(message.senderGuestId);
          }
        },
        onReadReceipt: (payload) => {
          if (!payload?.guestId || !payload?.lastReadAt) return;
          setLiveReceipts((prev) => {
            const existing = prev[payload.guestId];
            if (
              existing &&
              Date.parse(existing.lastReadAt) >= Date.parse(payload.lastReadAt)
            ) {
              return prev;
            }
            return {
              ...prev,
              [payload.guestId]: {
                displayName: payload.displayName,
                lastReadAt: payload.lastReadAt,
              },
            };
          });
        },
        onTyping: (payload) => {
          if (!payload?.guestId || payload.guestId === guestId) return;
          if (!payload.isTyping) {
            clearTypingUser(payload.guestId);
            return;
          }
          const existingTimer = typingTimeoutsRef.current.get(payload.guestId);
          if (existingTimer) {
            clearTimeout(existingTimer);
          }
          setTypingUsersMap((prev) =>
            prev[payload.guestId] === payload.displayName
              ? prev
              : { ...prev, [payload.guestId]: payload.displayName }
          );
          const timer = setTimeout(() => {
            clearTypingUser(payload.guestId);
          }, 3500);
          typingTimeoutsRef.current.set(payload.guestId, timer);
        },
        onMediaStatus: (payload) => {
          if (!payload?.guestId || !payload?.driveUrl) return;
          setMemberMediaStatuses((prev) => {
            const byUrl = prev[payload.driveUrl] ?? {};
            const existing = byUrl[payload.guestId];
            if (
              existing &&
              existing.status === payload.status &&
              Math.round(existing.progress * 100) ===
                Math.round(payload.progress * 100)
            ) {
              return prev;
            }
            return {
              ...prev,
              [payload.driveUrl]: {
                ...byUrl,
                [payload.guestId]: payload,
              },
            };
          });
        },
        onRoomUpdated: (payload) => {
          if (payload.reason === "room_ended") {
            roomEndedCallbackRef.current?.();
            return;
          }

          if (payload.reason === "left") {
            if (payload.actorGuestId) {
              recentlyLeftGuestIdsRef.current.set(
                payload.actorGuestId,
                Date.now()
              );
            }
            appendMessage({
              id: `left-${Date.now()}`,
              kind: "system",
              text: `${payload.actorName ?? "Someone"} left the room`,
              sentAt: new Date().toISOString(),
            });
          }

          if (payload.reason === "host_changed") {
            appendMessage({
              id: `host-${Date.now()}`,
              kind: "system",
              text: payload.newHostName
                ? `${payload.newHostName} is now the host`
                : "Host transferred",
              sentAt: new Date().toISOString(),
            });
            if (payload.newHostGuestId === guestId) {
              becameHostCallbackRef.current?.();
            }
          }

          if (payload.reason === "media" && payload.mediaTitle) {
            const verb =
              payload.mediaAction === "selected"
                ? "selected"
                : payload.mediaAction === "removed"
                  ? "removed"
                  : "added";
            appendMessage({
              id: `media-${Date.now()}`,
              kind: "system",
              text: `${payload.actorName ?? "Someone"} ${verb} ${payload.mediaTitle}`,
              sentAt: new Date().toISOString(),
            });
          }

          void refetchRef.current();
        },
        onPresenceSync: (ids, members) => {
          hasSyncedPresenceRef.current = true;
          onlineGuestIdsRef.current = new Set(ids);
          setOnlineGuestIds(ids);
          setPresenceMembers(members);
        },
        onPresenceJoin: (member) => {
          void refetchRef.current();
          if (member.guestId === guestId) return;

          // Cancel any pending offline message if they just reconnected quickly
          const pendingLeave = pendingLeaveTimersRef.current.get(
            member.guestId
          );
          if (pendingLeave) {
            clearTimeout(pendingLeave);
            pendingLeaveTimersRef.current.delete(member.guestId);
            onlineGuestIdsRef.current.add(member.guestId);
            return;
          }

          // Ignore initial snapshot joins for members already in the room
          if (!hasSyncedPresenceRef.current) {
            onlineGuestIdsRef.current.add(member.guestId);
            return;
          }

          // Ignore duplicate join events if already marked online
          if (onlineGuestIdsRef.current.has(member.guestId) && !member.justJoined) {
            return;
          }

          onlineGuestIdsRef.current.add(member.guestId);
          appendMessage({
            id: `join-${member.guestId}-${Date.now()}`,
            kind: "system",
            text: member.justJoined
              ? `${member.displayName} joined the room`
              : `${member.displayName} came online`,
            sentAt: new Date().toISOString(),
          });
        },
        onPresenceLeave: (member) => {
          if (member.guestId === guestId) return;
          clearTypingUser(member.guestId);
          const leftAt = recentlyLeftGuestIdsRef.current.get(member.guestId);
          if (leftAt && Date.now() - leftAt < 5000) {
            return;
          }
          if (pendingLeaveTimersRef.current.has(member.guestId)) {
            return;
          }
          const timer = setTimeout(() => {
            pendingLeaveTimersRef.current.delete(member.guestId);
            onlineGuestIdsRef.current.delete(member.guestId);
            appendMessage({
              id: `leave-${member.guestId}-${Date.now()}`,
              kind: "system",
              text: `${member.displayName} went offline`,
              sentAt: new Date().toISOString(),
            });
          }, 5000);
          pendingLeaveTimersRef.current.set(member.guestId, timer);
        },
        onStatusChange: (status) => {
          setRealtimeStatus(status);
          if (status === "SUBSCRIBED") {
            justJoinedRef.current = false;
            // Reconcile state on initial connect and any network reconnect
            void refetchRef.current();
          }
        },
      }
    );

    sendCommandRef.current = sub.sendPlaybackCommand;
    sendChatRef.current = sub.sendChatMessage;
    sendReadReceiptRef.current = sub.sendReadReceipt;
    sendTypingRef.current = sub.sendTyping;
    sendMediaStatusRef.current = sub.sendMediaStatus;
    sendRoomUpdatedRef.current = sub.sendRoomUpdated;

    const pendingLeaveTimers = pendingLeaveTimersRef.current;
    return () => {
      hasSyncedPresenceRef.current = false;
      for (const timer of pendingLeaveTimers.values()) {
        clearTimeout(timer);
      }
      pendingLeaveTimers.clear();
      sendCommandRef.current = null;
      sendChatRef.current = null;
      sendReadReceiptRef.current = null;
      sendTypingRef.current = null;
      sendMediaStatusRef.current = null;
      sendRoomUpdatedRef.current = null;
      sub.unsubscribe().catch(() => {});
    };
  }, [
    roomId,
    guestId,
    username,
    isRoomLoaded,
    appendMessage,
    clearTypingUser,
  ]);

  const sendPlaybackCommand = useCallback(
    async (payload: PlaybackCommandPayload) => {
      if (sendCommandRef.current) {
        await sendCommandRef.current(payload);
      }
    },
    []
  );

  const sendChatMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !guestId || !username || !roomId) return;

      tempMsgSeqRef.current += 1;
      const tempId = `temp-${guestId}-${Date.now()}-${tempMsgSeqRef.current}`;
      const optimisticMsg: RoomChatMessage = {
        id: tempId,
        kind: "chat",
        senderGuestId: guestId,
        senderName: username,
        text: trimmed,
        sentAt: new Date().toISOString(),
      };

      appendMessage(optimisticMsg);

      try {
        const persisted = await persistRoomMessage(roomId, trimmed);
        setLiveMessages((prev) => {
          const alreadyHasPersisted = prev.some((m) => m.id === persisted.id);
          if (alreadyHasPersisted) {
            return prev.filter((m) => m.id !== tempId);
          }
          const tempIdx = prev.findIndex((m) => m.id === tempId);
          if (tempIdx === -1) {
            return [...prev.slice(-199), { ...persisted, clientKey: tempId }];
          }
          const next = [...prev];
          next[tempIdx] = { ...persisted, clientKey: tempId };
          return next;
        });
        if (sendChatRef.current) {
          await sendChatRef.current(persisted);
        }
      } catch {
        // Fallback to live broadcast if persisting fails (e.g. offline or pending migration)
        if (sendChatRef.current) {
          await sendChatRef.current(optimisticMsg).catch(() => {});
        }
      }
    },
    [roomId, guestId, username, appendMessage]
  );

  const markChatRead = useCallback(
    (readAtIso?: string) => {
      if (!roomId || !guestId || !username) return;
      const targetIso = readAtIso ?? new Date().toISOString();
      const targetMs = Date.parse(targetIso);
      if (Number.isNaN(targetMs) || targetMs <= lastMarkedReadAtRef.current) {
        return;
      }
      lastMarkedReadAtRef.current = targetMs;

      void sendReadReceiptRef.current
        ?.({
          guestId,
          displayName: username,
          lastReadAt: targetIso,
        })
        .catch(() => {});

      const now = Date.now();
      if (now - lastReadPersistAtRef.current >= 1200) {
        lastReadPersistAtRef.current = now;
        void markRoomChatRead(roomId, targetIso).catch(() => {});
      }
    },
    [roomId, guestId, username]
  );

  const notifyTyping = useCallback(
    (isTyping: boolean) => {
      if (!guestId || !username) return;
      const now = Date.now();
      if (isTyping) {
        if (wasTypingRef.current && now - lastTypingSentAtRef.current < 2000) {
          return;
        }
        wasTypingRef.current = true;
        lastTypingSentAtRef.current = now;
      } else {
        if (!wasTypingRef.current) return;
        wasTypingRef.current = false;
      }
      void sendTypingRef.current
        ?.({
          guestId,
          displayName: username,
          isTyping,
        })
        .catch(() => {});
    },
    [guestId, username]
  );

  const sendMediaStatus = useCallback(
    (
      driveUrl: string,
      status: MediaDownloadStatusPayload["status"],
      progress: number
    ) => {
      if (!guestId || !username || !driveUrl) return;
      void sendMediaStatusRef.current
        ?.({
          guestId,
          displayName: username,
          driveUrl,
          status,
          progress,
          sentAt: new Date().toISOString(),
        })
        .catch(() => {});
    },
    [guestId, username]
  );

  const sendRoomUpdated = useCallback(
    async (
      reason: RoomUpdatedPayload["reason"],
      extra?: {
        newHostGuestId?: string | null;
        newHostName?: string | null;
        mediaTitle?: string | null;
        mediaAction?: "added" | "selected" | "removed";
      }
    ) => {
      if (sendRoomUpdatedRef.current) {
        await sendRoomUpdatedRef.current({
          reason,
          actorGuestId: guestId ?? undefined,
          actorName: username ?? undefined,
          newHostGuestId: extra?.newHostGuestId ?? null,
          newHostName: extra?.newHostName ?? null,
          mediaTitle: extra?.mediaTitle ?? null,
          mediaAction: extra?.mediaAction,
          sentAt: new Date().toISOString(),
        });
      }
    },
    [guestId, username]
  );

  const identity =
    guestId && username ? { guestId, displayName: username } : null;

  return {
    room,
    participants,
    roomMedia,
    currentParticipant,
    isHost,
    identity,
    onlineGuestIds,
    presenceMembers,
    realtimeStatus,
    chatMessages,
    isLoadingOlder,
    hasMoreMessages,
    loadOlderMessages,
    readReceipts,
    typingUsers,
    memberMediaStatuses,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    sendPlaybackCommand,
    sendChatMessage,
    markChatRead,
    notifyTyping,
    sendMediaStatus,
    sendRoomUpdated,
  };
}
