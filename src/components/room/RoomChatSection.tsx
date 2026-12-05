import { formatMessageTime } from "@/lib/format";
import { THEME } from "@/lib/theme";
import type { RoomChatMessage } from "@/types/room";
import { Send } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface RoomChatSectionProps {
  messages: RoomChatMessage[];
  currentGuestId?: string;
  onSendMessage: (text: string) => Promise<void>;
}

export function RoomChatSection({
  messages,
  currentGuestId,
  onSendMessage,
}: RoomChatSectionProps) {
  const { bottom } = useSafeAreaInsets();
  const listRef = useRef<FlatList<RoomChatMessage>>(null);
  const [draft, setDraft] = useState("");

  const handleSend = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void onSendMessage(text);
  };

  return (
    <>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        className="flex-1"
        contentContainerClassName="px-4 py-3"
        keyboardDismissMode="interactive"
        onContentSizeChange={() => {
          listRef.current?.scrollToEnd({ animated: true });
        }}
        ListEmptyComponent={
          <View className="items-center py-12">
            <Text className="text-xs text-secondary">No messages yet</Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const prev = index > 0 ? messages[index - 1] : null;

          if (item.kind === "system") {
            return (
              <View className="my-2 self-center rounded-full border border-border bg-surface px-3 py-1">
                <Text className="text-[11px] font-medium text-secondary">
                  {item.text}
                </Text>
              </View>
            );
          }

          const isSelf = item.senderGuestId === currentGuestId;
          const isSameSenderAsPrev =
            prev?.kind === "chat" && prev.senderGuestId === item.senderGuestId;
          const showSender = !isSelf && !isSameSenderAsPrev;
          const timeLabel = formatMessageTime(item.sentAt);

          return (
            <View
              className={`${isSameSenderAsPrev ? "mt-1" : "mt-3"} ${
                isSelf ? "items-end" : "items-start"
              }`}
            >
              {showSender ? (
                <Text className="mb-1 ml-1 text-[11px] font-medium text-secondary">
                  {item.senderName}
                </Text>
              ) : null}

              <View
                className={`max-w-[78%] rounded-2xl px-3.5 py-2 ${
                  isSelf
                    ? "rounded-br-sm bg-primary"
                    : "rounded-bl-sm border border-border bg-surface"
                }`}
              >
                <Text
                  className={`text-[14px] leading-5 ${
                    isSelf ? "text-[#090909]" : "text-primary"
                  }`}
                >
                  {item.text}
                </Text>
                {timeLabel ? (
                  <Text
                    className={`mt-1 self-end text-[10px] ${
                      isSelf ? "text-[#090909]/55" : "text-secondary"
                    }`}
                  >
                    {timeLabel}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        }}
      />

      <View
        style={{ paddingBottom: Math.max(bottom, 10) }}
        className="flex-row items-center gap-2 border-t border-border bg-surface px-4 pt-2.5"
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Chat with the room..."
          placeholderTextColor={THEME.secondary}
          returnKeyType="send"
          onSubmitEditing={handleSend}
          maxLength={300}
          className="flex-1 rounded-full border border-border bg-bg px-4 py-2.5 text-sm text-primary"
        />
        <Pressable
          onPress={handleSend}
          disabled={!draft.trim()}
          className={`h-10 w-10 items-center justify-center rounded-full ${
            draft.trim() ? "bg-accent active:opacity-80" : "bg-elevated"
          }`}
        >
          <Send
            size={16}
            color={draft.trim() ? "#090909" : THEME.secondary}
          />
        </Pressable>
      </View>
    </>
  );
}
