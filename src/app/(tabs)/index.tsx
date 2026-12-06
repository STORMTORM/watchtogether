import { CreateRoomBottomSheet } from "@/components/room/CreateRoomBottomSheet";
import { EditUsernameBottomSheet } from "@/components/room/EditUsernameBottomSheet";
import { JoinRoomBottomSheet } from "@/components/room/JoinRoomBottomSheet";
import { Skeleton } from "@/components/ui/Skeleton";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { queryKeys } from "@/hooks/queryKeys";
import { useIdentity } from "@/hooks/useIdentity";
import { useJoinedRooms } from "@/hooks/useJoinedRooms";
import { usePublicRooms } from "@/hooks/usePublicRooms";
import { isSupabaseConfigured } from "@/lib/supabase";
import { THEME } from "@/lib/theme";
import { fetchRoomDetails, joinRoomByCode } from "@/services/roomService";
import type { Room } from "@/types/room";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import {
  Bookmark,
  Globe,
  Hash,
  Lock,
  Pencil,
  Plus,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function HomeScreen() {
	const queryClient = useQueryClient();
	const {
		username,
		initializationError,
		retryInitialization,
	} = useIdentity();
	const {
		data: joinedRooms = [],
		isLoading: isLoadingJoined,
	} = useJoinedRooms();
	const {
		data: publicRooms = [],
		isLoading,
		error,
	} = usePublicRooms();

	const joinedIds = new Set(joinedRooms.map((r) => r.id));
	const discoverPublicRooms = publicRooms.filter((r) => !joinedIds.has(r.id));

	const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [isJoinOpen, setIsJoinOpen] = useState(false);
	const [isEditUsernameOpen, setIsEditUsernameOpen] = useState(false);

	const handleOpenJoinedRoom = async (room: Room) => {
		if (!isSupabaseConfigured) return;
		try {
			setJoiningRoomId(room.id);
			await queryClient.fetchQuery({
				queryKey: queryKeys.roomDetails(room.id),
				queryFn: () => fetchRoomDetails(room.id),
			});
			router.push(`/room/${room.id}`);
		} catch (err) {
			Alert.alert(
				"Could not open room",
				err instanceof Error ? err.message : "Unknown error",
			);
		} finally {
			setJoiningRoomId(null);
		}
	};

	const handleJoinPublicRoom = async (room: Room) => {
		if (!isSupabaseConfigured) {
			Alert.alert(
				"Supabase not configured",
				"Add your Supabase URL and anon key to .env to join live rooms.",
			);
			return;
		}

		try {
			setJoiningRoomId(room.id);
			const { room: joined, is_new_member } = await joinRoomByCode({
				roomCode: room.room_code,
			});
			await queryClient.invalidateQueries({
				queryKey: queryKeys.joinedRooms,
			});
			await queryClient.fetchQuery({
				queryKey: queryKeys.roomDetails(joined.id),
				queryFn: () => fetchRoomDetails(joined.id),
			});
			router.push(
				is_new_member
					? `/room/${joined.id}?justJoined=1`
					: `/room/${joined.id}`,
			);
		} catch (err) {
			Alert.alert(
				"Could not join room",
				err instanceof Error ? err.message : "Unknown error",
			);
		} finally {
			setJoiningRoomId(null);
		}
	};

	return (
		<SafeAreaView edges={["top"]} style={{ flex: 1 }} className="bg-bg">
			{/* Sticky Header */}
			<View className="flex-row items-center justify-between gap-3 bg-bg px-5 pb-3 pt-4">
				<Text className="text-3xl font-bold tracking-tight text-primary">
					WatchTogether
				</Text>
				{username ? (
					<Pressable
						onPress={() => {
							void Haptics.impactAsync(
								Haptics.ImpactFeedbackStyle.Light,
							).catch(() => {});
							setIsEditUsernameOpen(true);
						}}
						accessibilityLabel="Edit username"
						style={{
							backgroundColor: "rgba(255, 255, 255, 0.06)",
						}}
						className="flex-row items-center gap-1.5 rounded-full px-2.5 py-1 active:opacity-70"
					>
						<Text
							className="max-w-[130px] text-[13px] font-medium text-primary/90"
							numberOfLines={1}
						>
							{username}
						</Text>
						<Pencil size={11} color="rgba(255, 255, 255, 0.45)" />
					</Pressable>
				) : null}
			</View>

			<ScrollView
				className="flex-1"
				contentContainerClassName="gap-6 px-5 pb-10 pt-2"
			>

				{initializationError ? (
					<Pressable
						onPress={() => {
							void retryInitialization();
						}}
						className="rounded-xl border border-[#4C1D1D] bg-[#2A1414] px-4 py-3 active:opacity-80"
					>
						<Text className="text-xs font-semibold text-[#F87171]">
							Identity setup failed (tap to retry)
						</Text>
						<Text className="mt-1 text-xs text-secondary">
							{initializationError}
						</Text>
					</Pressable>
				) : null}

				{/* Primary Room Actions */}
				<View className="gap-3">
					<Pressable
						onPress={() => {
							void Haptics.impactAsync(
								Haptics.ImpactFeedbackStyle.Light,
							).catch(() => {});
							setIsCreateOpen(true);
						}}
						className="flex-row items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3.5 active:opacity-80"
					>
						<Plus size={18} color="#090909" strokeWidth={2.4} />
						<Text className="text-[15px] font-semibold tracking-tight text-bg">
							Create Room
						</Text>
					</Pressable>
					<Pressable
						onPress={() => {
							void Haptics.impactAsync(
								Haptics.ImpactFeedbackStyle.Light,
							).catch(() => {});
							setIsJoinOpen(true);
						}}
						className="flex-row items-center justify-center gap-2 rounded-xl border border-border bg-elevated px-5 py-3.5 active:opacity-80"
					>
						<Hash size={17} color={THEME.primary} />
						<Text className="text-[15px] font-semibold tracking-tight text-primary">
							Join with Code
						</Text>
					</Pressable>
				</View>

				{/* Your Joined Rooms */}
				{isLoadingJoined || joinedRooms.length > 0 ? (
					<View className="gap-3 pt-1">
						<View className="flex-row items-center justify-between">
							<View className="flex-row items-center gap-2">
								<Bookmark size={15} color={THEME.secondary} />
								<Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
									Your Rooms
								</Text>
							</View>
							<Text className="text-xs text-secondary">
								{joinedRooms.length} joined
							</Text>
						</View>

						{isLoadingJoined ? (
							<SurfaceCard className="flex-row items-center justify-between gap-3">
								<View className="flex-1 gap-2">
									<Skeleton className="h-4 w-40" />
									<Skeleton className="h-3 w-20" />
								</View>
								<Skeleton className="h-5 w-10 rounded-full" />
							</SurfaceCard>
						) : (
							<View className="gap-3">
								{joinedRooms.map((room) => {
									const isOpening = joiningRoomId === room.id;
									return (
										<Pressable
											key={room.id}
											onPress={() => {
												void handleOpenJoinedRoom(room);
											}}
											disabled={isOpening}
											className="active:opacity-80"
										>
											<SurfaceCard className="flex-row items-center justify-between gap-3">
												<View className="flex-1 gap-1">
													<View className="flex-row items-center gap-1.5">
														{!room.is_public ? (
															<Lock
																size={13}
																color={
																	THEME.secondary
																}
															/>
														) : null}
														<Text
															className="flex-1 text-base font-semibold text-primary"
															numberOfLines={1}
														>
															{room.name}
														</Text>
													</View>
													<Text className="font-mono text-xs tracking-widest text-secondary">
														{room.room_code}
													</Text>
												</View>

												{isOpening ? (
													<ActivityIndicator
														size="small"
														color={THEME.accent}
													/>
												) : (
													<View className="flex-row items-center gap-1.5">
														<Users
															size={16}
															color={
																THEME.secondary
															}
														/>
														<Text className="text-sm font-medium text-secondary">
															{room.participant_count ??
																0}
														</Text>
													</View>
												)}
											</SurfaceCard>
										</Pressable>
									);
								})}
							</View>
						)}
					</View>
				) : null}

				{/* Public Rooms */}
				<View className="gap-3 pt-1">
					<View className="flex-row items-center justify-between">
						<View className="flex-row items-center gap-2">
							<Globe size={16} color={THEME.secondary} />
							<Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
								Public Rooms
							</Text>
						</View>
						<Text className="text-xs text-secondary">
							{discoverPublicRooms.length} active
						</Text>
					</View>

					{isLoading ? (
						<View className="gap-3">
							{[0, 1, 2].map((idx) => (
								<SurfaceCard
									key={idx}
									className="flex-row items-center justify-between gap-3"
								>
									<View className="flex-1 gap-2">
										<Skeleton className="h-4 w-40" />
										<Skeleton className="h-3 w-20" />
									</View>
									<Skeleton className="h-5 w-10 rounded-full" />
								</SurfaceCard>
							))}
						</View>
					) : error ? (
						<SurfaceCard className="gap-2">
							<Text className="text-sm font-medium text-[#F87171]">
								Unable to load public rooms
							</Text>
							<Text className="text-xs text-secondary">
								{error instanceof Error
									? error.message
									: "Check connection"}
							</Text>
						</SurfaceCard>
					) : discoverPublicRooms.length === 0 ? (
						<SurfaceCard className="items-center gap-2 py-8">
							<Users size={22} color={THEME.secondary} />
							<Text className="text-sm font-medium text-primary">
								No new public rooms right now
							</Text>
							<Text className="text-center text-xs text-secondary">
								{isSupabaseConfigured
									? "Create a public room to start a shared watch party."
									: "Configure Supabase to discover and join live public rooms."}
							</Text>
						</SurfaceCard>
					) : (
						<View className="gap-3">
							{discoverPublicRooms.map((room) => {
								const isJoining = joiningRoomId === room.id;
								return (
									<Pressable
										key={room.id}
										onPress={() =>
											handleJoinPublicRoom(room)
										}
										disabled={isJoining}
										className="active:opacity-80"
									>
										<SurfaceCard className="flex-row items-center justify-between gap-3">
											<View className="flex-1 gap-1">
												<Text
													className="text-base font-semibold text-primary"
													numberOfLines={1}
												>
													{room.name}
												</Text>
												<Text className="font-mono text-xs tracking-widest text-secondary">
													{room.room_code}
												</Text>
											</View>

											{isJoining ? (
												<ActivityIndicator
													size="small"
													color={THEME.accent}
												/>
											) : (
												<View className="flex-row items-center gap-1.5">
													<Users
														size={16}
														color={THEME.secondary}
													/>
													<Text className="text-sm font-medium text-secondary">
														{room.participant_count ??
															0}
													</Text>
												</View>
											)}
										</SurfaceCard>
									</Pressable>
								);
							})}
						</View>
					)}
				</View>
			</ScrollView>
			<CreateRoomBottomSheet
				visible={isCreateOpen}
				onClose={() => setIsCreateOpen(false)}
			/>
			<JoinRoomBottomSheet
				visible={isJoinOpen}
				onClose={() => setIsJoinOpen(false)}
			/>
			<EditUsernameBottomSheet
				visible={isEditUsernameOpen}
				onClose={() => setIsEditUsernameOpen(false)}
			/>
		</SafeAreaView>
	);
}
