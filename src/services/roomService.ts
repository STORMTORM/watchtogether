import { initializeIdentity } from "@/lib/identity";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";
import type {
  CreateRoomInput,
  JoinRoomInput,
  JoinRoomResult,
  LeaveRoomResult,
  MediaDownloadStatusPayload,
  PlaybackCommandPayload,
  PlaybackStatus,
  PresenceState,
  ReadReceiptPayload,
  Room,
  RoomChatMessage,
  RoomDetails,
  RoomMediaItem,
  RoomParticipant,
  RoomStatus,
  RoomUpdatedPayload,
  TypingPayload,
} from "@/types/room";
import type { RealtimeChannel } from "@supabase/supabase-js";

export async function fetchJoinedRooms(): Promise<Room[]> {
  if (!isSupabaseConfigured) {
    return [];
  }

  await initializeIdentity();
  const client = requireSupabase();
  const { data, error } = await client.rpc("get_joined_rooms");

  if (error) {
    throw new Error(error.message);
  }

  return Array.isArray(data) ? (data as Room[]) : [];
}

export async function createRoom(input: CreateRoomInput): Promise<Room> {
  await initializeIdentity();
  const client = requireSupabase();

  const { data, error } = await client.rpc("create_room", {
    p_name: input.name.trim(),
    p_is_public: false,
    p_selected_media_title: input.selectedMediaTitle ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as Room;
}

export async function joinRoomByCode(
  input: JoinRoomInput
): Promise<JoinRoomResult> {
  await initializeIdentity();
  const client = requireSupabase();
  const normalizedCode = input.roomCode.trim().toUpperCase();

  const { data, error } = await client.rpc("join_room_by_code", {
    p_room_code: normalizedCode,
  });

  if (error) {
    throw new Error(error.message);
  }

  const parsed = data as Partial<JoinRoomResult> & Partial<Room>;
  if (parsed && parsed.room) {
    return {
      room: parsed.room,
      is_new_member: Boolean(parsed.is_new_member),
    };
  }
  return {
    room: data as Room,
    is_new_member: false,
  };
}

export async function fetchRoomDetails(roomId: string): Promise<RoomDetails> {
  await initializeIdentity();
  const client = requireSupabase();

  const { data, error } = await client.rpc("get_room_details", {
    p_room_id: roomId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as RoomDetails;
}

export async function setParticipantReady(
  roomId: string,
  isReady: boolean
): Promise<RoomParticipant> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("set_participant_ready", {
    p_room_id: roomId,
    p_is_ready: isReady,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as RoomParticipant;
}

export async function addRoomMedia(
  roomId: string,
  title: string,
  driveUrl: string
): Promise<RoomMediaItem> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("add_room_media", {
    p_room_id: roomId,
    p_title: title.trim(),
    p_drive_url: driveUrl.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as RoomMediaItem;
}

export async function removeRoomMedia(
  roomId: string,
  mediaId: string
): Promise<void> {
  const client = requireSupabase();

  const { error } = await client.rpc("remove_room_media", {
    p_room_id: roomId,
    p_media_id: mediaId,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function transferRoomHost(
  roomId: string,
  newHostGuestId: string
): Promise<string> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("transfer_room_host", {
    p_room_id: roomId,
    p_new_host_guest_id: newHostGuestId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export async function updateRoomState(
  roomId: string,
  patch: {
    status?: RoomStatus;
    selectedMediaId?: string | null;
    selectedMediaTitle?: string | null;
    playbackStatus?: PlaybackStatus;
    playbackPosition?: number;
  }
): Promise<Room> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("update_room_state", {
    p_room_id: roomId,
    p_status: patch.status ?? null,
    p_selected_media_title: patch.selectedMediaTitle ?? null,
    p_playback_status: patch.playbackStatus ?? null,
    p_playback_position: patch.playbackPosition ?? null,
    p_selected_media_id: patch.selectedMediaId ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as Room;
}

export async function leaveRoom(roomId: string): Promise<LeaveRoomResult> {
  if (!isSupabaseConfigured) {
    return {
      host_migrated: false,
      new_host_guest_id: null,
      new_host_username: null,
      empty_grace_until: null,
    };
  }
  const client = requireSupabase();

  const { data, error } = await client.rpc("leave_room", {
    p_room_id: roomId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as LeaveRoomResult;
}

export async function sendRoomMessage(
  roomId: string,
  text: string
): Promise<RoomChatMessage> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("send_room_message", {
    p_room_id: roomId,
    p_text: text.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as RoomChatMessage;
}

export async function fetchOlderRoomMessages(
  roomId: string,
  beforeIso: string,
  limit = 50
): Promise<RoomChatMessage[]> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("get_room_messages_before", {
    p_room_id: roomId,
    p_before: beforeIso,
    p_limit: limit,
  });

  if (error) {
    throw new Error(error.message);
  }

  return Array.isArray(data) ? (data as RoomChatMessage[]) : [];
}

export async function markRoomChatRead(
  roomId: string,
  readAt?: string
): Promise<string | null> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("mark_room_chat_read", {
    p_room_id: roomId,
    p_read_at: readAt ?? new Date().toISOString(),
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data as string | null) ?? null;
}

export async function endRoom(roomId: string): Promise<Room> {
  const client = requireSupabase();

  const { data, error } = await client.rpc("end_room", {
    p_room_id: roomId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as Room;
}

export interface RoomRealtimeCallbacks {
  onPlaybackCommand?: (payload: PlaybackCommandPayload) => void;
  onChatMessage?: (message: RoomChatMessage) => void;
  onReadReceipt?: (payload: ReadReceiptPayload) => void;
  onTyping?: (payload: TypingPayload) => void;
  onMediaStatus?: (payload: MediaDownloadStatusPayload) => void;
  onRoomUpdated?: (payload: RoomUpdatedPayload) => void;
  onPresenceSync?: (onlineGuestIds: string[], members: PresenceState[]) => void;
  onPresenceJoin?: (member: PresenceState) => void;
  onPresenceLeave?: (member: PresenceState) => void;
  onStatusChange?: (status: string) => void;
}

export function subscribeToRoomRealtime(
  roomId: string,
  presence: PresenceState,
  callbacks: RoomRealtimeCallbacks
): {
  sendPlaybackCommand: (payload: PlaybackCommandPayload) => Promise<void>;
  sendChatMessage: (message: RoomChatMessage) => Promise<void>;
  sendReadReceipt: (payload: ReadReceiptPayload) => Promise<void>;
  sendTyping: (payload: TypingPayload) => Promise<void>;
  sendMediaStatus: (payload: MediaDownloadStatusPayload) => Promise<void>;
  sendRoomUpdated: (payload: RoomUpdatedPayload) => Promise<void>;
  unsubscribe: () => Promise<void>;
} {
  const client = requireSupabase();
  const channel: RealtimeChannel = client.channel(`room:${roomId}`, {
    config: {
      presence: { key: presence.guestId },
      broadcast: { self: false },
    },
  });

  channel.on("broadcast", { event: "playback_command" }, ({ payload }) => {
    callbacks.onPlaybackCommand?.(payload as PlaybackCommandPayload);
  });

  channel.on("broadcast", { event: "chat_message" }, ({ payload }) => {
    callbacks.onChatMessage?.(payload as RoomChatMessage);
  });

  channel.on("broadcast", { event: "read_receipt" }, ({ payload }) => {
    callbacks.onReadReceipt?.(payload as ReadReceiptPayload);
  });

  channel.on("broadcast", { event: "typing" }, ({ payload }) => {
    callbacks.onTyping?.(payload as TypingPayload);
  });

  channel.on("broadcast", { event: "media_status" }, ({ payload }) => {
    callbacks.onMediaStatus?.(payload as MediaDownloadStatusPayload);
  });

  channel.on("broadcast", { event: "room_updated" }, ({ payload }) => {
    callbacks.onRoomUpdated?.(payload as RoomUpdatedPayload);
  });

  channel.on("presence", { event: "sync" }, () => {
    const state = channel.presenceState<PresenceState>();
    const members: PresenceState[] = [];
    const onlineGuestIds: string[] = [];

    for (const [key, entries] of Object.entries(state)) {
      onlineGuestIds.push(key);
      if (entries.length > 0) {
        members.push(entries[0]);
      }
    }

    callbacks.onPresenceSync?.(onlineGuestIds, members);
  });

  channel.on("presence", { event: "join" }, ({ newPresences }) => {
    for (const entry of newPresences as unknown as PresenceState[]) {
      if (entry?.guestId) {
        callbacks.onPresenceJoin?.(entry);
      }
    }
  });

  channel.on("presence", { event: "leave" }, ({ leftPresences }) => {
    for (const entry of leftPresences as unknown as PresenceState[]) {
      if (entry?.guestId) {
        callbacks.onPresenceLeave?.(entry);
      }
    }
  });

  channel.subscribe(async (status) => {
    callbacks.onStatusChange?.(status);
    if (status === "SUBSCRIBED") {
      await channel.track(presence);
    }
  });

  return {
    sendPlaybackCommand: async (payload: PlaybackCommandPayload) => {
      await channel.send({
        type: "broadcast",
        event: "playback_command",
        payload,
      });
    },
    sendChatMessage: async (message: RoomChatMessage) => {
      await channel.send({
        type: "broadcast",
        event: "chat_message",
        payload: message,
      });
    },
    sendReadReceipt: async (payload: ReadReceiptPayload) => {
      await channel.send({
        type: "broadcast",
        event: "read_receipt",
        payload,
      });
    },
    sendTyping: async (payload: TypingPayload) => {
      await channel.send({
        type: "broadcast",
        event: "typing",
        payload,
      });
    },
    sendMediaStatus: async (payload: MediaDownloadStatusPayload) => {
      await channel.send({
        type: "broadcast",
        event: "media_status",
        payload,
      });
    },
    sendRoomUpdated: async (payload: RoomUpdatedPayload) => {
      await channel.send({
        type: "broadcast",
        event: "room_updated",
        payload,
      });
    },
    unsubscribe: async () => {
      await client.removeChannel(channel);
    },
  };
}
