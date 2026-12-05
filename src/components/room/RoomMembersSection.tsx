import { THEME } from "@/lib/theme";
import type { RoomParticipant } from "@/types/room";
import { Crown } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface RoomMembersSectionProps {
  participants: RoomParticipant[];
  onlineGuestIds: string[];
  currentGuestId?: string;
  isHost: boolean;
  onTransferHost: (member: RoomParticipant) => void;
}

export function RoomMembersSection({
  participants,
  onlineGuestIds,
  currentGuestId,
  isHost,
  onTransferHost,
}: RoomMembersSectionProps) {
  const { bottom } = useSafeAreaInsets();

  const visibleMembers = participants.filter(
    (p) => onlineGuestIds.includes(p.guest_id) || p.guest_id === currentGuestId
  );

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ paddingBottom: Math.max(bottom, 20) }}
      contentContainerClassName="gap-2.5 px-4 py-4"
    >
      {visibleMembers.map((p) => {
        const isParticipantHost = p.role === "host";
        const isSelf = p.guest_id === currentGuestId;
        const canTransfer = isHost && !isParticipantHost && !isSelf;

        return (
          <Pressable
            key={p.id}
            onPress={() => {
              if (canTransfer) onTransferHost(p);
            }}
            disabled={!canTransfer}
            className="flex-row items-center rounded-2xl border border-border bg-surface px-4 py-3.5 active:opacity-85"
          >
            <View className="flex-1 flex-row items-center gap-2">
              {isParticipantHost ? (
                <Crown size={14} color={THEME.accent} />
              ) : null}
              <Text
                className="text-sm font-semibold text-primary"
                numberOfLines={1}
              >
                {p.display_name}
              </Text>
              {isSelf ? (
                <Text className="text-xs text-secondary">(You)</Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
