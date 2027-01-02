import { formatMessageTime } from "@/lib/format";
import { THEME } from "@/lib/theme";
import type { RoomChatMessage } from "@/types/room";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { ArrowDown, MessageCircle, Send } from "lucide-react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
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
	isLoadingOlder?: boolean;
	hasMoreMessages?: boolean;
	onLoadOlderMessages?: () => void;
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

interface ChatRowMeta {
	item: RoomChatMessage;
	key: string;
	isSelf: boolean;
	prevSameSender: boolean;
	nextSameSender: boolean;
	showTimeDivider: boolean;
	showSender: boolean;
	isPending: boolean;
	timeLabel: string;
}

interface ChatMessageRowProps {
	row: ChatRowMeta;
	isSelected: boolean;
	isCopied: boolean;
	seenByLabel: string;
	onToggleSelect: (id: string) => void;
	onCopy: (item: RoomChatMessage) => void;
}

const ChatMessageRow = memo(function ChatMessageRow({
	row,
	isSelected,
	isCopied,
	seenByLabel,
	onToggleSelect,
	onCopy,
}: ChatMessageRowProps) {
	const {
		item,
		isSelf,
		prevSameSender,
		nextSameSender,
		showTimeDivider,
		showSender,
		isPending,
		timeLabel,
	} = row;

	if (item.kind === "system") {
		return (
			<View className="my-2.5 items-center px-4">
				<Text className="text-center text-[11px] font-medium text-secondary/75">
					{item.text}
				</Text>
			</View>
		);
	}

	const bubbleRadius = {
		borderTopLeftRadius: !isSelf && prevSameSender ? 6 : 16,
		borderBottomLeftRadius: !isSelf ? (nextSameSender ? 6 : 5) : 16,
		borderTopRightRadius: isSelf && prevSameSender ? 6 : 16,
		borderBottomRightRadius: isSelf ? (nextSameSender ? 6 : 5) : 16,
	};

	return (
		<View>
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
					onPress={() => onToggleSelect(item.id)}
					onLongPress={() => onCopy(item)}
					delayLongPress={260}
					style={[
						bubbleRadius,
						{
							backgroundColor: isSelf ? "#F5F5F5" : "#1A1A1C",
							maxWidth: "80%",
							opacity: isPending ? 0.72 : 1,
						},
					]}
					className="px-3.5 py-2 active:opacity-85"
				>
					<Text
						style={{
							color: isSelf ? "#090909" : "#F5F5F5",
						}}
						className="text-[14px] leading-[20px]"
					>
						{item.text}
					</Text>
				</Pressable>

				{isCopied ? (
					<Animated.Text
						entering={FadeIn.duration(120)}
						className={`mt-1 text-[10px] font-medium text-primary/80 ${
							isSelf ? "mr-1.5" : "ml-1.5"
						}`}
					>
						Copied
					</Animated.Text>
				) : isSelected && timeLabel ? (
					<Text
						className={`mt-1 text-[10px] text-secondary/75 ${
							isSelf ? "mr-1.5" : "ml-1.5"
						}`}
					>
						{timeLabel}
					</Text>
				) : null}

				{seenByLabel ? (
					<Animated.Text
						entering={FadeIn.duration(160)}
						className="mr-1 mt-1 text-[10px] font-medium text-secondary/70"
					>
						{seenByLabel}
					</Animated.Text>
				) : null}
			</View>
		</View>
	);
});

function TypingDot({ delay }: { delay: number }) {
	const opacity = useSharedValue(0.35);

	useEffect(() => {
		opacity.value = withDelay(
			delay,
			withRepeat(
				withSequence(
					withTiming(1, { duration: 380 }),
					withTiming(0.3, { duration: 380 }),
				),
				-1,
				false,
			),
		);
	}, [delay, opacity]);

	const animatedStyle = useAnimatedStyle(() => ({
		opacity: opacity.value,
	}));

	return (
		<Animated.View
			style={animatedStyle}
			className="h-1 w-1 rounded-full bg-secondary"
		/>
	);
}

const TypingDots = memo(function TypingDots() {
	return (
		<View className="flex-row items-center gap-[3px]">
			<TypingDot delay={0} />
			<TypingDot delay={150} />
			<TypingDot delay={300} />
		</View>
	);
});

interface ChatComposerProps {
	bottomInset: number;
	isKeyboardVisible: boolean;
	onSendMessage: (text: string) => Promise<void>;
	onTyping?: (isTyping: boolean) => void;
}

const ChatComposer = memo(function ChatComposer({
	bottomInset,
	isKeyboardVisible,
	onSendMessage,
	onTyping,
}: ChatComposerProps) {
	const [draft, setDraft] = useState("");
	const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const hasDraft = draft.trim().length > 0;

	useEffect(() => {
		return () => {
			if (typingStopTimerRef.current) {
				clearTimeout(typingStopTimerRef.current);
			}
			onTyping?.(false);
		};
	}, [onTyping]);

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
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
		setDraft("");
		void onSendMessage(text);
	};

	return (
		<View
			style={{
				paddingBottom: isKeyboardVisible
					? 8
					: Math.max(bottomInset, 10),
			}}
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
							draft.length >= 290
								? "text-[#F87171]"
								: "text-secondary"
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
					style={{
						transform: [{ translateX: -1 }, { translateY: 1 }],
					}}
				/>
			</Pressable>
		</View>
	);
});

export function RoomChatSection({
	messages,
	currentGuestId,
	isKeyboardVisible = false,
	readReceipts,
	typingUsers = [],
	isLoadingOlder = false,
	hasMoreMessages = false,
	onLoadOlderMessages,
	onSendMessage,
	onMarkRead,
	onTyping,
}: RoomChatSectionProps) {
	const { bottom } = useSafeAreaInsets();
	const listRef = useRef<FlatList<ChatRowMeta>>(null);
	const isNearBottomRef = useRef(true);
	const prevLatestKeyRef = useRef<string | null>(null);
	const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
		null,
	);
	const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
	const [isNearBottom, setIsNearBottom] = useState(true);
	const [dismissedUnreadId, setDismissedUnreadId] = useState<string | null>(
		null,
	);

	// Precompute timestamps, grouping, and dividers once per messages change
	// in an inverted order (index 0 = newest at the bottom of the screen).
	const chatRows = useMemo<ChatRowMeta[]>(() => {
		const len = messages.length;
		if (len === 0) return [];
		const parsedMs = new Array<number>(len);
		for (let i = 0; i < len; i++) {
			parsedMs[i] = Date.parse(messages[i].sentAt);
		}
		const withinGap = (aMs: number, bMs: number) =>
			Number.isNaN(aMs) || Number.isNaN(bMs)
				? true
				: Math.abs(bMs - aMs) <= GROUP_GAP_MS;

		const rows = new Array<ChatRowMeta>(len);
		for (let i = 0; i < len; i++) {
			const item = messages[i];
			const prev = i > 0 ? messages[i - 1] : null;
			const next = i < len - 1 ? messages[i + 1] : null;
			const isSelf = item.senderGuestId === currentGuestId;
			const prevSameSender =
				item.kind === "chat" &&
				prev?.kind === "chat" &&
				prev.senderGuestId === item.senderGuestId &&
				withinGap(parsedMs[i - 1], parsedMs[i]);
			const nextSameSender =
				item.kind === "chat" &&
				next?.kind === "chat" &&
				next.senderGuestId === item.senderGuestId &&
				withinGap(parsedMs[i], parsedMs[i + 1]);
			const showTimeDivider =
				item.kind === "chat" &&
				(!prev ||
					prev.kind !== "chat" ||
					!withinGap(parsedMs[i - 1], parsedMs[i]));

			rows[len - 1 - i] = {
				item,
				key: item.clientKey ?? item.id,
				isSelf,
				prevSameSender,
				nextSameSender,
				showTimeDivider,
				showSender: item.kind === "chat" && !isSelf && !prevSameSender,
				isPending: isSelf && item.id.startsWith("temp-"),
				timeLabel:
					item.kind === "chat" ? formatMessageTime(item.sentAt) : "",
			};
		}
		return rows;
	}, [messages, currentGuestId]);

	const latestMessage = chatRows[0]?.item;
	const lastOwnChatIndex = useMemo(() => {
		if (!currentGuestId) return -1;
		for (let i = 0; i < chatRows.length; i++) {
			const m = chatRows[i].item;
			if (m.kind === "chat" && m.senderGuestId === currentGuestId) {
				return i;
			}
		}
		return -1;
	}, [chatRows, currentGuestId]);

	const seenByLabel = useMemo(() => {
		if (lastOwnChatIndex < 0 || !readReceipts || !currentGuestId) return "";
		const msg = chatRows[lastOwnChatIndex].item;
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
	}, [lastOwnChatIndex, chatRows, readReceipts, currentGuestId]);

	const typingLabel = formatTypingLabel(typingUsers);

	const hasUnreadBelow =
		!isNearBottom &&
		latestMessage?.kind === "chat" &&
		latestMessage.senderGuestId !== currentGuestId &&
		latestMessage.id !== dismissedUnreadId;

	useEffect(() => {
		if (!onMarkRead) return;
		if (
			latestMessage?.kind === "chat" &&
			!latestMessage.id.startsWith("temp-")
		) {
			onMarkRead(latestMessage.sentAt);
		}
	}, [latestMessage, onMarkRead]);

	useEffect(() => {
		return () => {
			if (copiedTimerRef.current) {
				clearTimeout(copiedTimerRef.current);
			}
		};
	}, []);

	useEffect(() => {
		const latestKey = latestMessage?.clientKey ?? latestMessage?.id ?? null;
		if (!latestKey || latestKey === prevLatestKeyRef.current) return;
		const isFirst = prevLatestKeyRef.current === null;
		prevLatestKeyRef.current = latestKey;
		if (isFirst) return;

		const isOwnMessage =
			latestMessage?.kind === "chat" &&
			latestMessage.senderGuestId === currentGuestId;

		if (isOwnMessage || isNearBottomRef.current) {
			listRef.current?.scrollToOffset({ offset: 0, animated: true });
		}
	}, [currentGuestId, latestMessage]);

	const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
		const distanceFromBottom = e.nativeEvent.contentOffset.y;
		const nearBottom = distanceFromBottom < 80;
		isNearBottomRef.current = nearBottom;
		setIsNearBottom((prev) => (prev === nearBottom ? prev : nearBottom));
	};

	const handleJumpToBottom = () => {
		void Haptics.selectionAsync().catch(() => {});
		if (latestMessage) {
			setDismissedUnreadId(latestMessage.id);
		}
		listRef.current?.scrollToOffset({ offset: 0, animated: true });
	};

	const handleToggleSelect = useCallback((id: string) => {
		void Haptics.selectionAsync().catch(() => {});
		setSelectedMessageId((curr) => (curr === id ? null : id));
	}, []);

	const handleCopyMessage = useCallback((item: RoomChatMessage) => {
		void Clipboard.setStringAsync(item.text);
		void Haptics.notificationAsync(
			Haptics.NotificationFeedbackType.Success,
		).catch(() => {});
		setCopiedMessageId(item.id);
		if (copiedTimerRef.current) {
			clearTimeout(copiedTimerRef.current);
		}
		copiedTimerRef.current = setTimeout(() => {
			setCopiedMessageId((curr) => (curr === item.id ? null : curr));
		}, 1400);
	}, []);

	const handleEndReached = useCallback(() => {
		if (hasMoreMessages && !isLoadingOlder) {
			onLoadOlderMessages?.();
		}
	}, [hasMoreMessages, isLoadingOlder, onLoadOlderMessages]);

	return (
		<View className="flex-1">
			<View className="relative flex-1">
				{chatRows.length === 0 ? (
					<Pressable
						onPress={() => Keyboard.dismiss()}
						className="flex-1 items-center justify-center gap-2 py-10"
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
				) : (
					<FlatList
						ref={listRef}
						data={chatRows}
						inverted
						keyExtractor={(row) => row.key}
						style={{ flex: 1 }}
						contentContainerClassName="px-3.5 pb-3 pt-4"
						showsVerticalScrollIndicator={false}
						keyboardDismissMode="interactive"
						keyboardShouldPersistTaps="handled"
						initialNumToRender={24}
						maxToRenderPerBatch={12}
						windowSize={11}
						removeClippedSubviews={false}
						onScroll={handleScroll}
						scrollEventThrottle={64}
						onEndReached={handleEndReached}
						onEndReachedThreshold={0.3}
						ListFooterComponent={
							isLoadingOlder ? (
								<View className="items-center py-3">
									<ActivityIndicator
										size="small"
										color={THEME.secondary}
									/>
								</View>
							) : undefined
						}
						renderItem={({ item: row, index }) => (
							<ChatMessageRow
								row={row}
								isSelected={selectedMessageId === row.item.id}
								isCopied={copiedMessageId === row.item.id}
								seenByLabel={
									index === lastOwnChatIndex
										? seenByLabel
										: ""
								}
								onToggleSelect={handleToggleSelect}
								onCopy={handleCopyMessage}
							/>
						)}
					/>
				)}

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
					className="flex-row items-center gap-2 px-4 pb-1"
				>
					<TypingDots />
					<Text className="text-[11px] font-medium text-secondary/80">
						{typingLabel}
					</Text>
				</Animated.View>
			) : null}

			<ChatComposer
				bottomInset={bottom}
				isKeyboardVisible={isKeyboardVisible}
				onSendMessage={onSendMessage}
				onTyping={onTyping}
			/>
		</View>
	);
}
