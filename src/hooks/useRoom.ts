import { queryKeys } from "@/hooks/queryKeys";
import { useIdentity } from "@/hooks/useIdentity";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  fetchRoomDetails,
  subscribeToRoomRealtime,
} from "@/services/roomService";
import type {
  PlaybackCommandPayload,
  PresenceState,
  RoomChatMessage,
  RoomUpdatedPayload,
} from "@/types/room";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const justJoinedRef = useRef(Boolean(justJoined));
  const recentlyLeftGuestIdsRef = useRef<Map<string, number>>(new Map());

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
  const initialRole =
    room && guestId && room.host_guest_id === guestId ? "host" : "participant";

  const appendMessage = useCallback((msg: RoomChatMessage) => {
    setChatMessages((prev) => [...prev.slice(-149), msg]);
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
        role: initialRole,
        onlineAt: new Date().toISOString(),
        justJoined: justJoinedRef.current,
      },
      {
        onPlaybackCommand: (payload) => {
          commandCallbackRef.current?.(payload);
        },
        onChatMessage: (message) => {
          appendMessage(message);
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
          setOnlineGuestIds(ids);
          setPresenceMembers(members);
        },
        onPresenceJoin: (member) => {
          void refetchRef.current();
          if (member.guestId === guestId) return;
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
          const leftAt = recentlyLeftGuestIdsRef.current.get(member.guestId);
          if (leftAt && Date.now() - leftAt < 5000) {
            return;
          }
          appendMessage({
            id: `leave-${member.guestId}-${Date.now()}`,
            kind: "system",
            text: `${member.displayName} went offline`,
            sentAt: new Date().toISOString(),
          });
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
    sendRoomUpdatedRef.current = sub.sendRoomUpdated;

    return () => {
      sendCommandRef.current = null;
      sendChatRef.current = null;
      sendRoomUpdatedRef.current = null;
      sub.unsubscribe().catch(() => {});
    };
  }, [roomId, guestId, username, isRoomLoaded, initialRole, appendMessage]);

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
      if (!trimmed || !guestId || !username) return;

      const msg: RoomChatMessage = {
        id: `msg-${guestId}-${Date.now()}`,
        kind: "chat",
        senderGuestId: guestId,
        senderName: username,
        text: trimmed,
        sentAt: new Date().toISOString(),
      };

      appendMessage(msg);
      if (sendChatRef.current) {
        await sendChatRef.current(msg);
      }
    },
    [guestId, username, appendMessage]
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
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    sendPlaybackCommand,
    sendChatMessage,
    sendRoomUpdated,
  };
}
