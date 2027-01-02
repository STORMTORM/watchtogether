import { THEME } from "@/lib/theme";
import type { Room } from "@/types/room";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import {
  Check,
  ChevronLeft,
  Copy,
  Film,
  MessageCircle,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { Keyboard, Pressable, Text, View } from "react-native";

export type RoomSection = "chat" | "media" | "members";

interface RoomHeaderProps {
	room: Room;
	activeSection: RoomSection;
	unreadChatCount: number;
	mediaCount: number;
	memberCount: number;
	realtimeStatus?: string;
	onSelectSection: (section: RoomSection) => void;
	onBack: () => void;
}

export function RoomHeader({
	room,
	activeSection,
	unreadChatCount,
	mediaCount,
	memberCount,
	realtimeStatus = "DISCONNECTED",
	onSelectSection,
	onBack,
}: RoomHeaderProps) {
	const [copied, setCopied] = useState(false);

	const isConnected = realtimeStatus === "SUBSCRIBED";
	const isError =
		realtimeStatus === "CHANNEL_ERROR" ||
		realtimeStatus === "TIMED_OUT" ||
		realtimeStatus === "CLOSED" ||
		realtimeStatus === "DISCONNECTED";
	const statusDotColor = isConnected
		? THEME.success
		: isError
			? "#F87171"
			: "#FBBF24";
	const statusLabel = isConnected
		? "Connected to room"
		: isError
			? "Offline"
			: "Connecting";

	const handleCopyCode = async () => {
		await Clipboard.setStringAsync(room.room_code);
		void Haptics.notificationAsync(
			Haptics.NotificationFeedbackType.Success,
		).catch(() => {});
		setCopied(true);
		setTimeout(() => setCopied(false), 1800);
	};

	const tabs: {
		key: RoomSection;
		label: string;
		Icon: typeof MessageCircle;
	}[] = [
		{
			key: "chat",
			label: unreadChatCount > 0 ? `Chat (${unreadChatCount} unread)` : "Chat",
			Icon: MessageCircle,
		},
		{
			key: "media",
			label: `Media (${mediaCount})`,
			Icon: Film,
		},
		{
			key: "members",
			label: `Members (${memberCount})`,
			Icon: Users,
		},
	];

	return (
		<View
			style={{
				borderBottomColor: "rgba(255, 255, 255, 0.08)",
				borderBottomWidth: 0.5,
			}}
			className="flex-row items-center gap-2.5 bg-surface px-3 py-2"
		>
			<Pressable
				onPress={onBack}
				accessibilityLabel="Back to Rooms"
				className="h-8 w-8 shrink-0 items-center justify-center rounded-full active:opacity-65"
			>
				<ChevronLeft size={20} color={THEME.primary} />
			</Pressable>

			<Pressable
				onPress={() => Keyboard.dismiss()}
				className="min-w-0 flex-1 gap-0.5 pr-2"
			>
				<Text
					className="text-[14px] font-semibold tracking-tight text-primary"
					numberOfLines={1}
					ellipsizeMode="tail"
				>
					{room.name}
				</Text>
				<View className="flex-row items-center gap-2">
					<Pressable
						onPress={() => {
							void handleCopyCode();
						}}
						hitSlop={4}
						className="flex-row items-center gap-1 self-start active:opacity-65"
					>
						<Text
							className={`font-mono text-[10px] font-medium tracking-widest ${
								copied ? "text-primary" : "text-secondary"
							}`}
						>
							{copied ? "COPIED" : room.room_code}
						</Text>
						{copied ? (
							<Check size={9} color={THEME.primary} />
						) : (
							<Copy size={9} color={THEME.secondary} />
						)}
					</Pressable>

					<View
						accessibilityLabel={statusLabel}
						className="flex-row items-center gap-1"
					>
						<View
							style={{ backgroundColor: statusDotColor }}
							className="h-1.5 w-1.5 rounded-full"
						/>
						{!isConnected ? (
							<Text
								style={{ color: statusDotColor }}
								className="text-[10px] font-medium"
							>
								{statusLabel}
							</Text>
						) : null}
					</View>
				</View>
			</Pressable>

			<View
				style={{
					borderColor: "rgba(255, 255, 255, 0.06)",
					borderWidth: 0.5,
				}}
				className="shrink-0 flex-row items-center gap-1.5 rounded-full bg-bg px-1 py-0.5"
			>
				{tabs.map(({ key, label, Icon }) => {
					const active = activeSection === key;
					return (
						<Pressable
							key={key}
							onPress={() => {
								if (!active) {
									void Haptics.selectionAsync().catch(() => {});
								}
								onSelectSection(key);
							}}
							accessibilityLabel={label}
							style={{
								backgroundColor: active
									? "rgba(255, 255, 255, 0.14)"
									: "transparent",
							}}
							className="relative h-8 w-10 items-center justify-center rounded-full active:opacity-75"
						>
							<Icon
								size={16}
								strokeWidth={active ? 2.2 : 1.8}
								color={active ? THEME.primary : THEME.secondary}
							/>
							{key === "chat" && unreadChatCount > 0 ? (
								<View
									style={{ backgroundColor: THEME.accent }}
									className="absolute right-2.5 top-1.5 h-1.5 w-1.5 rounded-full"
								/>
							) : null}
						</Pressable>
					);
				})}
			</View>
		</View>
	);
}
