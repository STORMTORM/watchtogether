export type RoomStatus = "lobby" | "playing" | "ended";
export type PlaybackStatus = "playing" | "paused";
export type ParticipantRole = "host" | "participant";

export interface Room {
  id: string;
  room_code: string;
  name: string;
  is_public?: boolean;
  host_guest_id: string | null;
  status: RoomStatus;
  selected_media_id: string | null;
  selected_media_title: string | null;
  playback_status: PlaybackStatus;
  playback_position: number;
  playback_updated_at: string;
  created_at: string;
  expires_at: string;
  empty_grace_until: string | null;
  participant_count?: number;
}

export interface RoomParticipant {
  id: string;
  room_id: string;
  guest_id: string;
  display_name: string;
  role: ParticipantRole;
  is_ready: boolean;
  joined_at: string;
  last_seen_at: string;
  last_read_at?: string | null;
}

export interface RoomMediaItem {
  id: string;
  room_id: string;
  added_by_guest_id: string;
  added_by_username: string;
  title: string;
  drive_url: string;
  created_at: string;
}

export interface RoomDetails {
  room: Room;
  participants: RoomParticipant[];
  media: RoomMediaItem[];
  messages?: RoomChatMessage[];
}

export interface GuestIdentity {
  guestId: string;
  displayName: string;
}

export interface CreateRoomInput {
  name: string;
  selectedMediaTitle?: string | null;
}

export interface JoinRoomInput {
  roomCode: string;
}

export interface JoinRoomResult {
  room: Room;
  is_new_member: boolean;
}

export type PlaybackCommandType = "play" | "pause" | "seek" | "sync_state";

export interface PlaybackCommandPayload {
  type: PlaybackCommandType;
  position: number;
  playbackStatus: PlaybackStatus;
  mediaTitle?: string | null;
  sentAt: string;
  senderGuestId: string;
  senderName?: string | null;
}

export interface PresenceState {
  guestId: string;
  displayName: string;
  role: ParticipantRole;
  onlineAt: string;
  justJoined?: boolean;
}

export interface RoomChatMessage {
  id: string;
  /** Stable local React key used to prevent flicker when reconciling optimistic sends. */
  clientKey?: string;
  kind: "chat" | "system";
  senderGuestId?: string;
  senderName?: string;
  text: string;
  sentAt: string;
}

export interface ReadReceiptPayload {
  guestId: string;
  displayName: string;
  lastReadAt: string;
}

export interface TypingPayload {
  guestId: string;
  displayName: string;
  isTyping: boolean;
}

export interface MediaDownloadStatusPayload {
  guestId: string;
  displayName: string;
  driveUrl: string;
  status: "none" | "downloading" | "paused" | "completed" | "error";
  progress: number;
  sentAt: string;
}

export interface RoomUpdatedPayload {
  reason:
    | "ready"
    | "media"
    | "status"
    | "joined"
    | "left"
    | "host_changed"
    | "room_ended";
  actorGuestId?: string;
  actorName?: string;
  newHostGuestId?: string | null;
  newHostName?: string | null;
  mediaTitle?: string | null;
  mediaAction?: "added" | "selected" | "removed";
  sentAt: string;
}

export interface LeaveRoomResult {
  host_migrated: boolean;
  new_host_guest_id: string | null;
  new_host_username: string | null;
  empty_grace_until: string | null;
}

export interface LocalMediaItem {
  id: string;
  title: string;
  durationSeconds: number;
  resolution: string;
  fileSizeLabel: string;
  codec: string;
  localUriPlaceholder: string;
}

export interface DownloadItem {
  id: string;
  title: string;
  progress: number;
  status: "completed" | "downloading" | "paused" | "queued";
  sizeLabel: string;
  downloadedLabel: string;
}
