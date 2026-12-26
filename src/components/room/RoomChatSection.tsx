import { formatMessageTime } from "@/lib/format";
import { THEME } from "@/lib/theme";
import type { RoomChatMessage } from "@/types/room";
import * as Haptics from "expo-haptics";
import { ArrowDown, MessageCircle, Send } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export interface ReadReceiptEntry {
  displayName: string;
  lastReadAt: string;
}

export interface TypingUserEntry {
  guestId: string;
  displayName: string;
}

interface RoomChatSectionProps {
  messages: RoomChatMessage[];
  currentGuestId?: string;
  isKeyboardVisible?: boolean;
  readReceipts?: Record<string, ReadReceiptEntry>;
  typingUsers?: TypingUserEntry[];
  onSendMessage: (text: string) => Promise<void>;
  onMarkRead?: (readAtIso?: string) => void;
  onTyping?: (isTyping: boolean) => void;
}

function formatSeenBy(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `Seen by ${names[0]}`;
  if (names.length === 2) return `Seen by ${names[0]}, ${names[1]}`;
  return `Seen by ${names[0]} + ${names.length - 1}`;
}

function formatTypingLabel(users: TypingUserEntry[]): string {
  if (users.length === 0) return "";
  if (users.length === 1) return `${users[0].displayName} is typing...`;
  if (users.length === 2) {
    return `${users[0].displayName} and ${users[1].displayName} are typing...`;
  }
  return `${users.length} people are typing...`;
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
  isKeyboardVisible = false,
  readReceipts,
  typingUsers = [],
  onSendMessage,
  onMarkRead,
  onTyping,
}: RoomChatSectionProps) {
  const { bottom } = useSafeAreaInsets();
  const listRef = useRef<FlatList<RoomChatMessage>>(null);
  const isNearBottomRef = useRef(true);
  const prevLatestIdRef = useRef<string | null>(null);
  const hasScrolledInitiallyRef = useRef(false);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  const lastOwnChatIndex = useMemo(() => {
    if (!currentGuestId) return -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.kind === "chat" && m.senderGuestId === currentGuestId) {
        return i;
      }
    }
    return -1;
  }, [messages, currentGuestId]);

  const seenByLabel = useMemo(() => {
    if (lastOwnChatIndex < 0 || !readReceipts || !currentGuestId) return "";
    const msg = messages[lastOwnChatIndex];
    const msgMs = Date.parse(msg.sentAt);
    if (Number.isNaN(msgMs)) return "";
    const names: string[] = [];
    for (const [id, receipt] of Object.entries(readReceipts)) {
      if (id === currentGuestId) continue;
      const readMs = Date.parse(receipt.lastReadAt);
      if (!Number.isNaN(readMs) && readMs >= msgMs) {
        names.push(receipt.displayName);
      }
    }
    return formatSeenBy(names);
  }, [lastOwnChatIndex, messages, readReceipts, currentGuestId]);

  const typingLabel = formatTypingLabel(typingUsers);

  const hasUnreadBelow =
    !isNearBottom &&
    latestMessage?.kind === "chat" &&
    latestMessage.senderGuestId !== currentGuestId &&
    latestMessage.id !== dismissedUnreadId;

  useEffect(() => {
    if (!onMarkRead) return;
    if (latestMessage?.kind === "chat") {
      onMarkRead(latestMessage.sentAt);
    }
  }, [latestMessage, onMarkRead]);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
      }
      onTyping?.(false);
    };
  }, [onTyping]);

  useEffect(() => {
    const latestId = latestMessage?.id ?? null;
    if (!latestId || latestId === prevLatestIdRef.current) return;
    prevLatestIdRef.current = latestId;

    const isOwnMessage =
      latestMessage?.kind === "chat" &&
      latestMessage.senderGuestId === currentGuestId;

    if (!hasScrolledInitiallyRef.current) {
      hasScrolledInitiallyRef.current = true;
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: false });
      });
      return;
    }

    if (isNearBottomRef.current || isOwnMessage) {
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: true });
      });
    }
  }, [currentGuestId, latestMessage]);

  useEffect(() => {
    if (!isKeyboardVisible || !isNearBottomRef.current) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [isKeyboardVisible]);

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

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (value.trim().length > 0) {
      onTyping?.(true);
      typingStopTimerRef.current = setTimeout(() => {
        onTyping?.(false);
      }, 2800);
    } else {
      onTyping?.(false);
    }
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text) return;
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    onTyping?.(false);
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
          keyExtractor={(item) => item.clientKey ?? item.id}
          className="flex-1"
          contentContainerClassName="px-3.5 pb-2 pt-3"
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onScroll={handleScroll}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (messages.length === 0) return;
            if (!hasScrolledInitiallyRef.current) {
              hasScrolledInitiallyRef.current = true;
              listRef.current?.scrollToEnd({ animated: false });
            } else if (isNearBottomRef.current) {
              listRef.current?.scrollToEnd({ animated: true });
            }
          }}
          ListEmptyComponent={
            <Pressable
              onPress={() => Keyboard.dismiss()}
              className="items-center gap-2 py-10"
            >
              <MessageCircle
                size={20}
                color={THEME.secondary}
                strokeWidth={1.75}
              />
              <Text className="text-xs font-medium text-secondary">
                Say hello to the room
              </Text>
            </Pressable>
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
              borderTopLeftRadius: !isSelf && prevSameSender ? 6 : 16,
              borderBottomLeftRadius: !isSelf
                ? nextSameSender
                  ? 6
                  : 5
                : 16,
              borderTopRightRadius: isSelf && prevSameSender ? 6 : 16,
              borderBottomRightRadius: isSelf
                ? nextSameSender
                  ? 6
                  : 5
                : 16,
            };

            return (
              <Animated.View entering={FadeIn.duration(150)}>
                {showTimeDivider && timeLabel ? (
                  <Text className="mb-2 mt-3.5 text-center text-[10px] font-medium tracking-wide text-secondary/65">
                    {timeLabel}
                  </Text>
                ) : null}

                <View
                  className={`${
                    showTimeDivider
                      ? "mt-0"
                      : prevSameSender
                        ? "mt-[3px]"
                        : "mt-2.5"
                  } ${isSelf ? "items-end" : "items-start"}`}
                >
                  {showSender ? (
                    <Text className="mb-1 ml-2.5 text-[11px] font-medium text-secondary/80">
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
                        backgroundColor: isSelf ? "#F5F5F5" : "#1A1A1C",
                        maxWidth: "80%",
                      },
                    ]}
                    className="px-3.5 py-2 active:opacity-85"
                  >
                    <Text
                      style={{ color: isSelf ? "#090909" : "#F5F5F5" }}
                      className="text-[14px] leading-[20px]"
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

                  {index === lastOwnChatIndex && seenByLabel ? (
                    <Text className="mr-1 mt-1 text-[10px] font-medium text-secondary/70">
                      {seenByLabel}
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

      {typingLabel ? (
        <Animated.View
          entering={FadeIn.duration(140)}
          exiting={FadeOut.duration(140)}
          className="px-4 pb-1"
        >
          <Text className="text-[11px] font-medium text-secondary/80">
            {typingLabel}
          </Text>
        </Animated.View>
      ) : null}

      <View
        style={{ paddingBottom: isKeyboardVisible ? 8 : Math.max(bottom, 10) }}
        className="flex-row items-end gap-2 px-3 pt-1.5"
      >
        <View
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.06)",
            borderColor: hasDraft
              ? "rgba(255, 255, 255, 0.28)"
              : "rgba(255, 255, 255, 0.16)",
            borderWidth: 0.75,
            minHeight: 40,
          }}
          className="flex-1 flex-row items-end gap-2 rounded-[22px] px-4 py-1"
        >
          <TextInput
            value={draft}
            onChangeText={handleDraftChange}
            placeholder="Message..."
            placeholderTextColor="rgba(255, 255, 255, 0.42)"
            multiline
            maxLength={300}
            style={{ maxHeight: 80 }}
            className="flex-1 py-1.5 text-[14px] leading-[20px] text-primary"
          />
          {draft.length >= 240 ? (
            <Text
              className={`mb-2 text-[10px] font-medium tabular-nums ${
                draft.length >= 290 ? "text-[#F87171]" : "text-secondary"
              }`}
            >
              {draft.length}/300
            </Text>
          ) : null}
        </View>

        <Pressable
          onPress={handleSend}
          disabled={!hasDraft}
          accessibilityLabel="Send message"
          style={{
            backgroundColor: hasDraft
              ? THEME.primary
              : "rgba(255, 255, 255, 0.08)",
          }}
          className="h-10 w-10 shrink-0 items-center justify-center rounded-full active:opacity-80"
        >
          <Send
            size={17}
            strokeWidth={2}
            color={hasDraft ? "#090909" : "rgba(255, 255, 255, 0.4)"}
            style={{ transform: [{ translateX: -1 }, { translateY: 1 }] }}
          />
        </Pressable>
      </View>
    </View>
  );
}
