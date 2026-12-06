import { formatMessageTime } from "@/lib/format";
import { THEME } from "@/lib/theme";
import type { RoomChatMessage } from "@/types/room";
import * as Haptics from "expo-haptics";
import { ArrowDown, ArrowUp, MessageCircle } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface RoomChatSectionProps {
  messages: RoomChatMessage[];
  currentGuestId?: string;
  onSendMessage: (text: string) => Promise<void>;
}

const GROUP_GAP_MS = 3 * 60 * 1000;

function isWithinGroupGap(aIso: string, bIso: string): boolean {
  const a = Date.parse(aIso);
  const b = Date.parse(bIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return true;
  return Math.abs(b - a) <= GROUP_GAP_MS;
}

export function RoomChatSection({
  messages,
  currentGuestId,
  onSendMessage,
}: RoomChatSectionProps) {
  const { bottom } = useSafeAreaInsets();
  const listRef = useRef<FlatList<RoomChatMessage>>(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(messages.length);

  const [draft, setDraft] = useState("");
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    null
  );
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [dismissedUnreadId, setDismissedUnreadId] = useState<string | null>(
    null
  );

  const hasDraft = draft.trim().length > 0;
  const latestMessage = messages[messages.length - 1];
  const hasUnreadBelow =
    !isNearBottom &&
    latestMessage?.kind === "chat" &&
    latestMessage.senderGuestId !== currentGuestId &&
    latestMessage.id !== dismissedUnreadId;

  useEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;

    if (messages.length <= prevCount) return;

    const latest = messages[messages.length - 1];
    const isOwnMessage =
      latest?.kind === "chat" && latest.senderGuestId === currentGuestId;

    if (isNearBottomRef.current || isOwnMessage) {
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: true });
      });
    }
  }, [currentGuestId, messages]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const distanceFromBottom =
      contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const nearBottom = distanceFromBottom < 60;
    isNearBottomRef.current = nearBottom;
    setIsNearBottom(nearBottom);
  };

  const handleJumpToBottom = () => {
    void Haptics.selectionAsync().catch(() => {});
    if (latestMessage) {
      setDismissedUnreadId(latestMessage.id);
    }
    listRef.current?.scrollToEnd({ animated: true });
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setDraft("");
    void onSendMessage(text);
  };

  return (
    <View className="flex-1">
      <View className="relative flex-1">
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          className="flex-1"
          contentContainerClassName="px-4 py-3"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onScroll={handleScroll}
          scrollEventThrottle={100}
          ListEmptyComponent={
            <View className="items-center gap-2 py-14">
              <MessageCircle
                size={20}
                color={THEME.secondary}
                strokeWidth={1.75}
              />
              <Text className="text-xs font-medium text-secondary">
                Say hello to the room
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const prev = index > 0 ? messages[index - 1] : null;
            const next =
              index < messages.length - 1 ? messages[index + 1] : null;

            if (item.kind === "system") {
              return (
                <Animated.View
                  entering={FadeIn.duration(150)}
                  className="my-2.5 items-center px-4"
                >
                  <Text className="text-center text-[11px] font-medium text-secondary/75">
                    {item.text}
                  </Text>
                </Animated.View>
              );
            }

            const isSelf = item.senderGuestId === currentGuestId;
            const prevSameSender =
              prev?.kind === "chat" &&
              prev.senderGuestId === item.senderGuestId &&
              isWithinGroupGap(prev.sentAt, item.sentAt);
            const nextSameSender =
              next?.kind === "chat" &&
              next.senderGuestId === item.senderGuestId &&
              isWithinGroupGap(item.sentAt, next.sentAt);

            const showTimeDivider =
              !prev ||
              prev.kind !== "chat" ||
              !isWithinGroupGap(prev.sentAt, item.sentAt);
            const showSender = !isSelf && !prevSameSender;
            const isSelected = selectedMessageId === item.id;
            const timeLabel = formatMessageTime(item.sentAt);

            const bubbleRadius = {
              borderTopLeftRadius: !isSelf && prevSameSender ? 6 : 18,
              borderBottomLeftRadius: !isSelf
                ? nextSameSender
                  ? 6
                  : 5
                : 18,
              borderTopRightRadius: isSelf && prevSameSender ? 6 : 18,
              borderBottomRightRadius: isSelf
                ? nextSameSender
                  ? 6
                  : 5
                : 18,
            };

            return (
              <Animated.View entering={FadeIn.duration(150)}>
                {showTimeDivider && timeLabel ? (
                  <Text className="mb-2 mt-3 text-center text-[10px] font-medium text-secondary/70">
                    {timeLabel}
                  </Text>
                ) : null}

                <View
                  className={`${
                    showTimeDivider
                      ? "mt-0"
                      : prevSameSender
                        ? "mt-[3px]"
                        : "mt-3"
                  } ${isSelf ? "items-end" : "items-start"}`}
                >
                  {showSender ? (
                    <Text className="mb-1 ml-3 text-[11px] font-medium text-secondary">
                      {item.senderName}
                    </Text>
                  ) : null}

                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setSelectedMessageId((curr) =>
                        curr === item.id ? null : item.id
                      );
                    }}
                    style={[
                      bubbleRadius,
                      {
                        backgroundColor: isSelf ? "#F5F5F5" : "#1C1C1E",
                        maxWidth: "78%",
                      },
                    ]}
                    className="px-3.5 py-2 active:opacity-85"
                  >
                    <Text
                      style={{ color: isSelf ? "#090909" : "#F5F5F5" }}
                      className="text-[14px] leading-[19px]"
                    >
                      {item.text}
                    </Text>
                  </Pressable>

                  {isSelected && timeLabel ? (
                    <Text
                      className={`mt-1 text-[10px] text-secondary/75 ${
                        isSelf ? "mr-1.5" : "ml-1.5"
                      }`}
                    >
                      {timeLabel}
                    </Text>
                  ) : null}
                </View>
              </Animated.View>
            );
          }}
        />

        {hasUnreadBelow ? (
          <View
            pointerEvents="box-none"
            className="absolute bottom-3 left-0 right-0 items-center"
          >
            <Pressable
              onPress={handleJumpToBottom}
              style={{
                backgroundColor: "rgba(28, 28, 30, 0.92)",
                borderColor: "rgba(255, 255, 255, 0.14)",
                borderWidth: 0.5,
              }}
              className="flex-row items-center gap-1 rounded-full px-3 py-1.5 active:opacity-80"
            >
              <ArrowDown size={12} color={THEME.primary} />
              <Text className="text-[11px] font-medium text-primary">
                New messages
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View
        style={{ paddingBottom: Math.max(bottom, 10) }}
        className="border-t border-border bg-surface px-3.5 pt-2.5"
      >
        <View
          style={{
            borderColor: "rgba(255, 255, 255, 0.1)",
            borderWidth: 0.5,
          }}
          className="flex-row items-end gap-2 rounded-[22px] bg-bg py-1.5 pl-4 pr-1.5"
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Message..."
            placeholderTextColor={THEME.secondary}
            multiline
            maxLength={300}
            style={{ maxHeight: 96 }}
            className="flex-1 py-1.5 text-[14px] leading-[19px] text-primary"
          />
          <Pressable
            onPress={handleSend}
            disabled={!hasDraft}
            accessibilityLabel="Send message"
            style={{
              backgroundColor: hasDraft
                ? THEME.primary
                : "rgba(255, 255, 255, 0.08)",
            }}
            className="h-8 w-8 items-center justify-center rounded-full active:opacity-80"
          >
            <ArrowUp
              size={16}
              strokeWidth={2.5}
              color={hasDraft ? "#090909" : THEME.secondary}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
