import { THEME } from "@/lib/theme";
import type { LocalDownloadItem } from "@/services/downloadService";
import type {
  MediaDownloadStatusPayload,
  RoomParticipant,
} from "@/types/room";
import { Crown, Power } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface RoomMembersSectionProps {
  participants: RoomParticipant[];
  onlineGuestIds: string[];
  currentGuestId?: string;
  isHost: boolean;
  activeMediaUrl?: string | null;
  ownDownload?: LocalDownloadItem;
  memberMediaStatuses?: Record<
    string,
    Record<string, MediaDownloadStatusPayload>
  >;
  onTransferHost: (member: RoomParticipant) => void;
  onEndRoom: () => void;
}

export function RoomMembersSection({
  participants,
  onlineGuestIds,
  currentGuestId,
  isHost,
  activeMediaUrl,
  ownDownload,
  memberMediaStatuses,
  onTransferHost,
  onEndRoom,
}: RoomMembersSectionProps) {
  const { bottom } = useSafeAreaInsets();

  const sortedMembers = useMemo(() => {
    return [...participants].sort((a, b) => {
      const aOnline =
        onlineGuestIds.includes(a.guest_id) || a.guest_id === currentGuestId;
      const bOnline =
        onlineGuestIds.includes(b.guest_id) || b.guest_id === currentGuestId;
      if (aOnline !== bOnline) return aOnline ? -1 : 1;
      if (a.role === "host" && b.role !== "host") return -1;
      if (b.role === "host" && a.role !== "host") return 1;
      return a.display_name.localeCompare(b.display_name);
    });
  }, [currentGuestId, onlineGuestIds, participants]);

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ paddingBottom: Math.max(bottom, 20) }}
      contentContainerClassName="gap-3 px-4 py-4"
    >
      <View
        style={{
          borderColor: "rgba(255, 255, 255, 0.08)",
          borderWidth: 0.5,
        }}
        className="overflow-hidden rounded-2xl bg-surface"
      >
        {sortedMembers.map((p, index) => {
          const isParticipantHost = p.role === "host";
          const isSelf = p.guest_id === currentGuestId;
          const isOnline =
            onlineGuestIds.includes(p.guest_id) || isSelf;
          const canTransfer = isHost && !isParticipantHost && !isSelf;
          const initial = (p.display_name.trim()[0] ?? "?").toUpperCase();

          const mediaStatus = activeMediaUrl
            ? isSelf
              ? ownDownload
                ? {
                    status: ownDownload.status,
                    progress: ownDownload.progress,
                  }
                : null
              : memberMediaStatuses?.[activeMediaUrl]?.[p.guest_id] ?? null
            : null;
          const mediaPct = mediaStatus
            ? Math.round(mediaStatus.progress * 100)
            : 0;
          const isReady = mediaStatus?.status === "completed";
          const isError = mediaStatus?.status === "error";
          const mediaSubtitle = isReady
            ? "Ready"
            : mediaStatus?.status === "downloading"
              ? `Downloading · ${mediaPct}%`
              : mediaStatus?.status === "paused"
                ? `Paused · ${mediaPct}%`
                : isError
                  ? "Download failed"
                  : null;
          const subtitle = !isOnline ? "Offline" : mediaSubtitle;
          const subtitleClass = !isOnline
            ? "text-secondary/65"
            : isReady
              ? "text-[#34D399]/90"
              : isError
                ? "text-[#F87171]"
                : "text-secondary";

          return (
            <Pressable
              key={p.id}
              onPress={() => {
                if (canTransfer) onTransferHost(p);
              }}
              disabled={!canTransfer}
              style={
                index > 0
                  ? {
                      borderTopColor: "rgba(255, 255, 255, 0.06)",
                      borderTopWidth: 0.5,
                    }
                  : undefined
              }
              className={`flex-row items-center justify-between gap-3 px-4 py-3.5 active:opacity-75 ${
                isOnline ? "" : "opacity-55"
              }`}
            >
              <View className="min-w-0 flex-1 flex-row items-center gap-3">
                <View className="relative h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08]">
                  <Text className="text-xs font-semibold text-primary">
                    {initial}
                  </Text>
                  {isOnline ? (
                    <View
                      style={{ borderColor: THEME.surface, borderWidth: 1.5 }}
                      className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#34D399]"
                    />
                  ) : null}
                </View>

                <View className="min-w-0 flex-1 gap-0.5">
                  <View className="flex-row items-center gap-1.5">
                    <Text
                      className="text-sm font-medium text-primary"
                      numberOfLines={1}
                    >
                      {p.display_name}
                    </Text>
                    {isSelf ? (
                      <Text className="text-xs text-secondary/70">(You)</Text>
                    ) : null}
                  </View>
                  {subtitle ? (
                    <Text
                      className={`text-[11px] tabular-nums ${subtitleClass}`}
                      numberOfLines={1}
                    >
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
              </View>

              {isParticipantHost ? (
                <View className="shrink-0 flex-row items-center gap-1">
                  <Crown size={12} color={THEME.secondary} />
                  <Text className="text-[11px] font-medium text-secondary">
                    Host
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {isHost && sortedMembers.length > 1 ? (
        <Text className="px-1 text-center text-[11px] text-secondary/75">
          Tap a member to transfer host
        </Text>
      ) : null}

      {isHost ? (
        <Pressable
          onPress={onEndRoom}
          accessibilityLabel="End Room"
          style={{
            backgroundColor: "rgba(248, 113, 113, 0.1)",
            borderColor: "rgba(248, 113, 113, 0.22)",
            borderWidth: 0.5,
          }}
          className="mt-1 flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 active:opacity-75"
        >
          <Power size={15} color="#F87171" />
          <Text className="text-sm font-semibold text-[#F87171]">End Room</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
