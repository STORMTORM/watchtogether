import { THEME } from "@/lib/theme";
import type { Room } from "@/types/room";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import {
  Check,
  ChevronLeft,
  Copy,
  Lock,
  LogOut,
  Power,
  Share2,
} from "lucide-react-native";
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
	onBack: () => void;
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
	onBack,
	onLeave,
	onEndRoom,
}: RoomHeaderProps) {
	const [copied, setCopied] = useState(false);

	const handleCopyCode = async () => {
		await Clipboard.setStringAsync(room.room_code);
		void Haptics.notificationAsync(
			Haptics.NotificationFeedbackType.Success,
		).catch(() => {});
		setCopied(true);
		setTimeout(() => setCopied(false), 1800);
	};

	const handleShare = async () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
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
		<View
			style={{
				borderBottomColor: "rgba(255, 255, 255, 0.08)",
				borderBottomWidth: 0.5,
			}}
			className="bg-surface"
		>
			<View className="flex-row items-center justify-between gap-2.5 px-3 pb-2.5 pt-3">
				<Pressable
					onPress={onBack}
					accessibilityLabel="Back to Rooms"
					className="h-8 w-8 items-center justify-center rounded-full active:opacity-65"
				>
					<ChevronLeft size={20} color={THEME.primary} />
				</Pressable>

				<View className="flex-1 gap-0.5">
					<View className="flex-row items-center gap-1.5">
						{!room.is_public ? (
							<Lock size={12} color={THEME.secondary} />
						) : null}
						<Text
							className="flex-1 text-[15px] font-semibold tracking-tight text-primary"
							numberOfLines={1}
						>
							{room.name}
						</Text>
					</View>
					<Pressable
						onPress={() => {
							void handleCopyCode();
						}}
						className="flex-row items-center gap-1 self-start active:opacity-65"
					>
						<Text
							className={`font-mono text-[11px] font-medium tracking-widest ${
								copied ? "text-primary" : "text-secondary"
							}`}
						>
							{copied ? "COPIED" : room.room_code}
						</Text>
						{copied ? (
							<Check size={10} color={THEME.primary} />
						) : (
							<Copy size={10} color={THEME.secondary} />
						)}
					</Pressable>
				</View>

				<View className="flex-row items-center gap-2">
					<Pressable
						onPress={() => {
							void handleShare();
						}}
						accessibilityLabel="Share Room"
						style={{ backgroundColor: "rgba(255, 255, 255, 0.07)" }}
						className="h-8 w-8 items-center justify-center rounded-full active:opacity-75"
					>
						<Share2 size={15} color={THEME.primary} />
					</Pressable>
					<Pressable
						onPress={onLeave}
						disabled={isLeaving}
						accessibilityLabel="Leave Room"
						style={{ backgroundColor: "rgba(255, 255, 255, 0.07)" }}
						className="h-8 w-8 items-center justify-center rounded-full active:opacity-75"
					>
						{isLeaving ? (
							<ActivityIndicator
								size="small"
								color={THEME.primary}
							/>
						) : (
							<LogOut size={16} color={THEME.primary} />
						)}
					</Pressable>
					{isHost ? (
						<Pressable
							onPress={onEndRoom}
							accessibilityLabel="End Room"
							style={{
								backgroundColor: "rgba(248, 113, 113, 0.14)",
							}}
							className="h-8 w-8 items-center justify-center rounded-full active:opacity-75"
						>
							<Power size={16} color="#F87171" />
						</Pressable>
					) : null}
				</View>
			</View>

			<View className="px-4 pb-2.5">
				<View
					style={{
						borderColor: "rgba(255, 255, 255, 0.06)",
						borderWidth: 0.5,
					}}
					className="flex-row rounded-xl bg-bg p-1"
				>
					{tabs.map((tab) => {
						const active = activeSection === tab.key;
						return (
							<Pressable
								key={tab.key}
								onPress={() => {
									if (!active) {
										void Haptics.selectionAsync().catch(
											() => {},
										);
									}
									onSelectSection(tab.key);
								}}
								style={{
									flex: 1,
									backgroundColor: active
										? "rgba(255, 255, 255, 0.1)"
										: "transparent",
								}}
								className="flex-row items-center justify-center gap-1.5 rounded-lg py-1.5"
							>
								<Text
									className={`text-xs font-semibold ${
										active
											? "text-primary"
											: "text-secondary"
									}`}
								>
									{tab.label}
								</Text>
								{tab.key === "chat" && unreadChatCount > 0 ? (
									<View className="h-1.5 w-1.5 rounded-full bg-accent" />
								) : null}
							</Pressable>
						);
					})}
				</View>
			</View>
		</View>
	);
}
