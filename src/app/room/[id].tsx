import { AddRoomMediaBottomSheet } from "@/components/room/AddRoomMediaBottomSheet";
import { RoomChatSection } from "@/components/room/RoomChatSection";
import { RoomHeader, type RoomSection } from "@/components/room/RoomHeader";
import { RoomMediaSection } from "@/components/room/RoomMediaSection";
import { RoomMembersSection } from "@/components/room/RoomMembersSection";
import {
  RoomVideoPlayer,
  type RoomVideoPlayerHandle,
} from "@/components/room/RoomVideoPlayer";
import { Skeleton } from "@/components/ui/Skeleton";
import { queryKeys } from "@/hooks/queryKeys";
import { useDownloads } from "@/hooks/useDownloads";
import { useRoom } from "@/hooks/useRoom";
import { useSoundboard } from "@/hooks/useSoundboard";
import { matchSoundboard } from "@/lib/soundboard";
import {
  addRoomMedia,
  endRoom,
  joinRoomByCode,
  removeRoomMedia,
  transferRoomHost,
  updateRoomState,
} from "@/services/roomService";
import type { LibraryItem } from "@/types/library";
import type {
  PlaybackCommandPayload,
  PlaybackStatus,
  RoomDetails,
  RoomMediaItem,
  RoomParticipant,
} from "@/types/room";
import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function RoomScreen() {
	const { id, justJoined } = useLocalSearchParams<{
		id: string;
		justJoined?: string;
	}>();
	const queryClient = useQueryClient();
	const playerHandleRef = useRef<RoomVideoPlayerHandle>(null);
	const hasHandledEndRef = useRef(false);

	const { downloads, startDownload, pauseDownload, resumeDownload } =
		useDownloads();
	const { playSound, playNotification } = useSoundboard();
	const hasInitializedSoundRef = useRef(false);
	const lastSoundChatKeyRef = useRef<string | null>(null);
	const [activeSection, setActiveSection] = useState<RoomSection>("chat");
	const [isAddMediaOpen, setIsAddMediaOpen] = useState(false);
	const [readChatCount, setReadChatCount] = useState(0);
	const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
	const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);

	useEffect(() => {
		const showEvent =
			Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
		const hideEvent =
			Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

		const showSub = Keyboard.addListener(showEvent, (e) => {
			setIsKeyboardVisible((e.endCoordinates?.height ?? 0) > 0);
		});
		const hideSub = Keyboard.addListener(hideEvent, () => {
			setIsKeyboardVisible(false);
		});
		const dimSub = Dimensions.addEventListener("change", () => {
			setIsKeyboardVisible(false);
		});

		return () => {
			showSub.remove();
			hideSub.remove();
			dimSub.remove();
		};
	}, []);

	const handleRoomEnded = useCallback(() => {
		if (hasHandledEndRef.current) return;
		hasHandledEndRef.current = true;
		if (id) {
			void queryClient.cancelQueries({
				queryKey: queryKeys.roomDetails(id),
			});
			queryClient.removeQueries({ queryKey: queryKeys.roomDetails(id) });
		}
		void queryClient.invalidateQueries({
			queryKey: queryKeys.joinedRooms,
		});
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)");
		}
		Alert.alert("Room Ended", "The host has closed this room.");
	}, [id, queryClient]);

	const handleBecameHost = useCallback(() => {
		Alert.alert(
			"You are now the host",
			"You can manage room media or end the room.",
		);
	}, []);

	const handleIncomingCommand = useCallback(
		(payload: PlaybackCommandPayload) => {
			playerHandleRef.current?.applyRemoteCommand(payload);
		},
		[],
	);

	const {
		room,
		participants,
		roomMedia,
		isHost,
		identity,
		onlineGuestIds,
		realtimeStatus,
		chatMessages,
		isLoadingOlder,
		hasMoreMessages,
		loadOlderMessages,
		readReceipts,
		typingUsers,
		memberMediaStatuses,
		isLoading,
		error,
		refetch,
		sendPlaybackCommand,
		sendChatMessage,
		markChatRead,
		notifyTyping,
		sendMediaStatus,
		sendRoomUpdated,
	} = useRoom(
		id,
		handleIncomingCommand,
		handleRoomEnded,
		handleBecameHost,
		justJoined === "1",
	);

	const lastBroadcastedMediaStatusRef = useRef<
		Map<string, { status: string; bucket: number }>
	>(new Map());
	const prevOnlineCountRef = useRef(0);

	// Broadcast our download status for each room media item on 10% milestones (10%, 20%, ..., 100%)
	useEffect(() => {
		if (realtimeStatus !== "SUBSCRIBED" || roomMedia.length === 0) return;

		const onlineCountIncreased =
			onlineGuestIds.length > prevOnlineCountRef.current;
		prevOnlineCountRef.current = onlineGuestIds.length;

		for (const item of roomMedia) {
			const dl = downloads.find((d) => d.sourceUrl === item.drive_url);
			if (!dl) continue;
			const pct = Math.round(dl.progress * 100);
			const bucket = Math.floor(pct / 10) * 10; // 0, 10, 20, ..., 100
			const prev = lastBroadcastedMediaStatusRef.current.get(
				item.drive_url,
			);

			const statusChanged = !prev || prev.status !== dl.status;
			const milestoneReached =
				dl.status === "downloading" && prev && bucket > prev.bucket;

			if (statusChanged || milestoneReached || onlineCountIncreased) {
				lastBroadcastedMediaStatusRef.current.set(item.drive_url, {
					status: dl.status,
					bucket,
				});
				sendMediaStatus(
					item.drive_url,
					dl.status,
					dl.status === "completed" ? 1 : bucket / 100,
				);
			}
		}
	}, [
		downloads,
		onlineGuestIds.length,
		realtimeStatus,
		roomMedia,
		sendMediaStatus,
	]);

	const latestChatMessage = chatMessages[chatMessages.length - 1] ?? null;
	useEffect(() => {
		if (!latestChatMessage) return;
		const key = latestChatMessage.clientKey ?? latestChatMessage.id;

		if (!hasInitializedSoundRef.current) {
			hasInitializedSoundRef.current = true;
			lastSoundChatKeyRef.current = key;
			return;
		}

		if (key === lastSoundChatKeyRef.current) return;
		lastSoundChatKeyRef.current = key;

		if (latestChatMessage.kind !== "chat") return;
		const match = matchSoundboard(latestChatMessage.text);
		if (match) {
			playSound(match);
			return;
		}
		if (
			(activeSection !== "chat" || isVideoFullscreen) &&
			latestChatMessage.senderGuestId !== identity?.guestId
		) {
			playNotification();
		}
	}, [
		activeSection,
		identity?.guestId,
		isVideoFullscreen,
		latestChatMessage,
		playNotification,
		playSound,
	]);

	const isHostOnline = Boolean(
		room?.host_guest_id &&
		(room.host_guest_id === identity?.guestId ||
			onlineGuestIds.includes(room.host_guest_id)),
	);
	const canControlMedia = isHost || !isHostOnline;

	const activeMedia = useMemo(() => {
		if (!room) return null;
		if (room.selected_media_id) {
			const byId = roomMedia.find((m) => m.id === room.selected_media_id);
			if (byId) return byId;
		}
		if (room.selected_media_title) {
			return (
				roomMedia.find((m) => m.title === room.selected_media_title) ??
				null
			);
		}
		return null;
	}, [room, roomMedia]);

	const activeDownload = useMemo(() => {
		if (!activeMedia) return undefined;
		return downloads.find(
			(d) =>
				d.sourceUrl === activeMedia.drive_url ||
				d.title.toLowerCase() === activeMedia.title.toLowerCase(),
		);
	}, [activeMedia, downloads]);

	const unreadChatCount =
		activeSection === "chat"
			? 0
			: Math.max(0, chatMessages.length - readChatCount);

	const handleSelectSection = (section: RoomSection) => {
		if (activeSection === "chat" || section === "chat") {
			setReadChatCount(chatMessages.length);
		}
		setActiveSection(section);
	};

	const handleDispatchCommand = useCallback(
		async (
			type: PlaybackCommandPayload["type"],
			nextStatus: PlaybackStatus,
			nextPosition: number,
		) => {
			if (!room) return;
			const nowIso = new Date().toISOString();

			if (type !== "sync_state") {
				queryClient.setQueryData<RoomDetails>(
					queryKeys.roomDetails(room.id),
					(prev) => {
						if (!prev) return prev;
						return {
							...prev,
							room: {
								...prev.room,
								playback_status: nextStatus,
								playback_position: nextPosition,
								playback_updated_at: nowIso,
							},
						};
					},
				);
			}

			const broadcastPromise = identity
				? sendPlaybackCommand({
						type,
						playbackStatus: nextStatus,
						position: nextPosition,
						sentAt: nowIso,
						senderGuestId: identity.guestId,
						senderName: identity.displayName,
					}).catch(() => {})
				: Promise.resolve();

			const dbPromise =
				type !== "sync_state"
					? updateRoomState(room.id, {
							playbackStatus: nextStatus,
							playbackPosition: nextPosition,
						}).catch(() => {})
					: Promise.resolve();

			await Promise.all([broadcastPromise, dbPromise]);
		},
		[identity, queryClient, room, sendPlaybackCommand],
	);

	const handleDownloadMedia = useCallback(
		async (item: RoomMediaItem) => {
			await startDownload({
				title: item.title,
				driveUrl: item.drive_url,
			});
		},
		[startDownload],
	);

	const handlePlayMedia = async (item: RoomMediaItem) => {
		if (!room || !canControlMedia) return;
		try {
			playerHandleRef.current?.resetForNewMedia();
			await updateRoomState(room.id, {
				status: "playing",
				selectedMediaId: item.id,
				selectedMediaTitle: item.title,
				playbackStatus: "playing",
				playbackPosition: 0,
			});
			await refetch();
			await sendRoomUpdated("media", {
				mediaTitle: item.title,
				mediaAction: "selected",
			});
		} catch (err) {
			Alert.alert(
				"Error",
				err instanceof Error ? err.message : "Could not play media",
			);
		}
	};

	const handleRemoveMedia = (item: RoomMediaItem) => {
		if (!room) return;
		Alert.alert("Remove Media", `Remove "${item.title}" from this room?`, [
			{ text: "Cancel", style: "cancel" },
			{
				text: "Remove",
				style: "destructive",
				onPress: () => {
					void (async () => {
						try {
							await removeRoomMedia(room.id, item.id);
							await refetch();
							await sendRoomUpdated("media", {
								mediaTitle: item.title,
								mediaAction: "removed",
							});
						} catch (err) {
							Alert.alert(
								"Error",
								err instanceof Error
									? err.message
									: "Could not remove media",
							);
						}
					})();
				},
			},
		]);
	};

	const handleAddFromLibrary = async (item: LibraryItem) => {
		if (!room) return;
		try {
			await addRoomMedia(room.id, item.title, item.driveUrl);
		} catch (err) {
			const message = err instanceof Error ? err.message : "";
			if (message.toLowerCase().includes("active room members")) {
				await joinRoomByCode({ roomCode: room.room_code });
				await addRoomMedia(room.id, item.title, item.driveUrl);
			} else {
				throw err;
			}
		}
		await refetch();
		await sendRoomUpdated("media", {
			mediaTitle: item.title,
			mediaAction: "added",
		});
	};

	const handleTransferHost = (member: RoomParticipant) => {
		if (!room || !isHost || member.guest_id === identity?.guestId) return;
		Alert.alert(
			"Make Host",
			`Transfer host controls to ${member.display_name}?`,
			[
				{ text: "Cancel", style: "cancel" },
				{
					text: "Transfer",
					onPress: () => {
						void (async () => {
							try {
								const newHostName = await transferRoomHost(
									room.id,
									member.guest_id,
								);
								await refetch();
								await sendRoomUpdated("host_changed", {
									newHostGuestId: member.guest_id,
									newHostName,
								});
							} catch (err) {
								Alert.alert(
									"Error",
									err instanceof Error
										? err.message
										: "Could not transfer host",
								);
							}
						})();
					},
				},
			],
		);
	};

	const handleBack = () => {
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)");
		}
	};

	const handleEndRoom = () => {
		if (!room || !isHost) return;
		Alert.alert(
			"End Room",
			"This will immediately close the room for all participants.",
			[
				{ text: "Cancel", style: "cancel" },
				{
					text: "End Room",
					style: "destructive",
					onPress: () => {
						void (async () => {
							try {
								hasHandledEndRef.current = true;
								await queryClient.cancelQueries({
									queryKey: queryKeys.roomDetails(room.id),
								});
								await endRoom(room.id);
								await sendRoomUpdated("room_ended").catch(
									() => {},
								);
								queryClient.removeQueries({
									queryKey: queryKeys.roomDetails(room.id),
								});
								await queryClient.invalidateQueries({
									queryKey: queryKeys.joinedRooms,
								});
								if (router.canGoBack()) {
									router.back();
								} else {
									router.replace("/(tabs)");
								}
							} catch (err) {
								hasHandledEndRef.current = false;
								Alert.alert(
									"Could not end room",
									err instanceof Error
										? err.message
										: "Unknown error",
								);
							}
						})();
					},
				},
			],
		);
	};

	const handleSendChat = async (text: string) => {
		await sendChatMessage(text);
		setReadChatCount((c) => c + 1);
	};

	if (isLoading && !room) {
		return (
			<SafeAreaView edges={["top"]} className="flex-1 bg-bg">
				<View
					style={{ width: "100%", aspectRatio: 16 / 9 }}
					className="bg-black"
				>
					<Skeleton className="h-full w-full rounded-none" />
				</View>
				<View className="gap-3 border-b border-border bg-surface px-4 py-3.5">
					<View className="flex-row items-center justify-between">
						<View className="gap-1.5">
							<Skeleton className="h-4 w-36" />
							<Skeleton className="h-3 w-20" />
						</View>
						<View className="flex-row gap-2">
							<Skeleton className="h-8 w-8 rounded-lg" />
							<Skeleton className="h-8 w-16 rounded-lg" />
						</View>
					</View>
					<View className="flex-row gap-4 pt-1">
						<Skeleton className="h-4 w-14" />
						<Skeleton className="h-4 w-16" />
						<Skeleton className="h-4 w-20" />
					</View>
				</View>
				<View className="flex-1 gap-3 px-4 py-4">
					<Skeleton className="h-10 w-52 rounded-2xl" />
					<Skeleton className="h-10 w-44 self-end rounded-2xl" />
					<Skeleton className="h-10 w-60 rounded-2xl" />
				</View>
			</SafeAreaView>
		);
	}

	if (error || !room) {
		return (
			<SafeAreaView className="flex-1 items-center justify-center gap-4 bg-bg px-6">
				<Text className="text-lg font-semibold text-primary">
					Room unavailable
				</Text>
				<Text className="text-center text-sm text-secondary">
					{error instanceof Error
						? error.message
						: "This room may have ended or expired."}
				</Text>
				<Pressable
					onPress={() => router.replace("/(tabs)")}
					className="flex-row items-center justify-center rounded-xl bg-accent px-5 py-3.5 active:opacity-80"
				>
					<Text className="text-[15px] font-semibold tracking-tight text-[#090909]">
						Back to Rooms
					</Text>
				</Pressable>
			</SafeAreaView>
		);
	}

	return (
		<SafeAreaView edges={["top"]} style={{ flex: 1 }} className="bg-bg">
			<KeyboardAvoidingView
				style={{
					flex: 1,
				}}
				behavior="padding"
			>
				<RoomVideoPlayer
					ref={playerHandleRef}
					room={room}
					activeMedia={activeMedia}
					activeDownload={activeDownload}
					isHost={isHost}
					realtimeStatus={realtimeStatus}
					latestChatMessage={
						chatMessages[chatMessages.length - 1] ?? null
					}
					currentGuestId={identity?.guestId}
					onDispatchCommand={handleDispatchCommand}
					onDownloadMedia={handleDownloadMedia}
					onPauseDownload={(downloadId) => {
						void pauseDownload(downloadId);
					}}
					onResumeDownload={(downloadId) => {
						void resumeDownload(downloadId);
					}}
					onFullscreenChange={setIsVideoFullscreen}
					onRefreshRoom={refetch}
				/>

				<RoomHeader
					room={room}
					activeSection={activeSection}
					unreadChatCount={unreadChatCount}
					mediaCount={roomMedia.length}
					memberCount={participants.length}
					realtimeStatus={realtimeStatus}
					onSelectSection={handleSelectSection}
					onBack={handleBack}
				/>

				{activeSection === "chat" ? (
					<RoomChatSection
						messages={chatMessages}
						currentGuestId={identity?.guestId}
						isKeyboardVisible={isKeyboardVisible}
						readReceipts={readReceipts}
						typingUsers={typingUsers}
						isLoadingOlder={isLoadingOlder}
						hasMoreMessages={hasMoreMessages}
						onLoadOlderMessages={() => {
							void loadOlderMessages();
						}}
						onSendMessage={handleSendChat}
						onMarkRead={markChatRead}
						onTyping={notifyTyping}
					/>
				) : activeSection === "media" ? (
					<RoomMediaSection
						room={room}
						media={roomMedia}
						downloads={downloads}
						isHost={isHost}
						canControlMedia={canControlMedia}
						currentGuestId={identity?.guestId}
						onOpenAddMedia={() => setIsAddMediaOpen(true)}
						onPlayMedia={(item) => {
							void handlePlayMedia(item);
						}}
						onDownloadMedia={(item) => {
							void handleDownloadMedia(item);
						}}
						onPauseDownload={(downloadId) => {
							void pauseDownload(downloadId);
						}}
						onResumeDownload={(downloadId) => {
							void resumeDownload(downloadId);
						}}
						onRemoveMedia={handleRemoveMedia}
					/>
				) : (
					<RoomMembersSection
						participants={participants}
						onlineGuestIds={onlineGuestIds}
						currentGuestId={identity?.guestId}
						isHost={isHost}
						activeMediaUrl={activeMedia?.drive_url ?? null}
						ownDownload={activeDownload}
						memberMediaStatuses={memberMediaStatuses}
						onTransferHost={handleTransferHost}
						onEndRoom={handleEndRoom}
					/>
				)}
			</KeyboardAvoidingView>

			<AddRoomMediaBottomSheet
				visible={isAddMediaOpen}
				onClose={() => setIsAddMediaOpen(false)}
				onAddToRoom={handleAddFromLibrary}
			/>
		</SafeAreaView>
	);
}
