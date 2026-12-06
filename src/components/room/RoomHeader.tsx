import { THEME } from "@/lib/theme";
import type { Room } from "@/types/room";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Lock, LogOut, Power, Share2 } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, Share, Text, View } from "react-native";

export type RoomSection = "chat" | "media" | "members";

interface RoomHeaderProps {
  room: Room;
  isHost: boolean;
  isLeaving: boolean;
  activeSection: RoomSection;
  unreadChatCount: number;
  mediaCount: number;
  memberCount: number;
  onSelectSection: (section: RoomSection) => void;
  onLeave: () => void;
  onEndRoom: () => void;
}

export function RoomHeader({
  room,
  isHost,
  isLeaving,
  activeSection,
  unreadChatCount,
  mediaCount,
  memberCount,
  onSelectSection,
  onLeave,
  onEndRoom,
}: RoomHeaderProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(room.room_code);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    await Share.share({
      message: `Join my WatchTogether room "${room.name}" with code: ${room.room_code}`,
    });
  };

  const tabs: { key: RoomSection; label: string }[] = [
    {
      key: "chat",
      label: unreadChatCount > 0 ? `Chat (${unreadChatCount})` : "Chat",
    },
    { key: "media", label: `Media (${mediaCount})` },
    { key: "members", label: `Members (${memberCount})` },
  ];

  return (
    <View className="border-b border-border bg-surface">
      <View className="flex-row items-center justify-between gap-3 px-4 pb-3 pt-3.5">
        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center gap-1.5">
            {!room.is_public ? (
              <Lock size={14} color={THEME.secondary} />
            ) : null}
            <Text
              className="flex-1 text-base font-bold text-primary"
              numberOfLines={1}
            >
              {room.name}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              void handleCopyCode();
            }}
            className="self-start active:opacity-70"
          >
            <Text className="font-mono text-xs font-semibold tracking-widest text-accent">
              {copied ? "COPIED" : room.room_code}
            </Text>
          </Pressable>
        </View>

        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => {
              void handleShare();
            }}
            accessibilityLabel="Share Room"
            className="h-9 w-9 items-center justify-center rounded-xl border border-border bg-elevated active:opacity-80"
          >
            <Share2 size={15} color={THEME.primary} />
          </Pressable>
          <Pressable
            onPress={onLeave}
            disabled={isLeaving}
            accessibilityLabel="Leave Room"
            className="h-9 w-9 items-center justify-center rounded-xl border border-border bg-elevated active:opacity-80"
          >
            {isLeaving ? (
              <ActivityIndicator size="small" color={THEME.primary} />
            ) : (
              <LogOut size={16} color={THEME.primary} />
            )}
          </Pressable>
          {isHost ? (
            <Pressable
              onPress={onEndRoom}
              accessibilityLabel="End Room"
              className="h-9 w-9 items-center justify-center rounded-xl border border-[#4C1D1D] bg-[#2A1414] active:opacity-80"
            >
              <Power size={16} color="#F87171" />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View className="w-full flex-row">
        {tabs.map((tab) => {
          const active = activeSection === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => onSelectSection(tab.key)}
              style={{ flex: 1 }}
              className={`flex-1 items-center border-b-2 pb-2.5 pt-1 ${
                active ? "border-accent" : "border-transparent"
              }`}
            >
              <View className="flex-row items-center gap-1.5">
                <Text
                  className={`text-xs font-semibold tracking-wide ${
                    active ? "text-primary" : "text-secondary"
                  }`}
                >
                  {tab.label}
                </Text>
                {tab.key === "chat" && unreadChatCount > 0 ? (
                  <View className="h-1.5 w-1.5 rounded-full bg-accent" />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
