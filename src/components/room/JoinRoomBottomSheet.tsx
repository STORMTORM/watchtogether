import { queryKeys } from "@/hooks/queryKeys";
import { isSupabaseConfigured } from "@/lib/supabase";
import { THEME } from "@/lib/theme";
import { fetchRoomDetails, joinRoomByCode } from "@/services/roomService";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { X } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const CODE_REGEX = /^[A-Z0-9]{6}$/;

interface JoinRoomBottomSheetProps {
	visible: boolean;
	onClose: () => void;
}

export const JoinRoomBottomSheet = memo(function JoinRoomBottomSheet({
	visible,
	onClose,
}: JoinRoomBottomSheetProps) {
	const sheetRef = useRef<BottomSheetModal>(null);
	const isPresentedRef = useRef(false);
	const insets = useSafeAreaInsets();
	const queryClient = useQueryClient();

	const [roomCode, setRoomCode] = useState("");
	const [codeError, setCodeError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (visible) {
			if (!isPresentedRef.current) {
				isPresentedRef.current = true;
				requestAnimationFrame(() => {
					sheetRef.current?.present();
				});
			}
		} else if (isPresentedRef.current) {
			isPresentedRef.current = false;
			sheetRef.current?.dismiss();
		}
	}, [visible]);

	const handleDismiss = useCallback(() => {
		isPresentedRef.current = false;
		setRoomCode("");
		setCodeError(null);
		onClose();
	}, [onClose]);

	const renderBackdrop = useCallback(
		(props: BottomSheetBackdropProps) => (
			<BottomSheetBackdrop
				{...props}
				disappearsOnIndex={-1}
				appearsOnIndex={0}
				opacity={0.7}
				pressBehavior="close"
			/>
		),
		[],
	);

	const handleCodeChange = (value: string) => {
		const cleaned = value
			.toUpperCase()
			.replace(/[^A-Z0-9]/g, "")
			.slice(0, 6);
		setRoomCode(cleaned);
		if (codeError) setCodeError(null);
	};

	const handleJoin = async () => {
		if (!CODE_REGEX.test(roomCode)) {
			setCodeError("Enter a valid 6-character room code");
			return;
		}

		if (!isSupabaseConfigured) {
			Alert.alert(
				"Supabase not configured",
				"Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env first.",
			);
			return;
		}

		try {
			setSubmitting(true);
			const { room, is_new_member } = await joinRoomByCode({ roomCode });
			await queryClient.invalidateQueries({
				queryKey: queryKeys.joinedRooms,
			});
			await queryClient.fetchQuery({
				queryKey: queryKeys.roomDetails(room.id),
				queryFn: () => fetchRoomDetails(room.id),
			});
			isPresentedRef.current = false;
			sheetRef.current?.dismiss();
			onClose();
			setTimeout(() => {
				router.push(
					is_new_member
						? `/room/${room.id}?justJoined=1`
						: `/room/${room.id}`,
				);
			}, 180);
		} catch (err) {
			setCodeError(
				err instanceof Error
					? err.message
					: "Room not found or expired",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const isDisabled = roomCode.length < 6 || submitting;

	return (
		<BottomSheetModal
			ref={sheetRef}
			enableDynamicSizing
			enablePanDownToClose
			keyboardBehavior="interactive"
			keyboardBlurBehavior="restore"
			onDismiss={handleDismiss}
			backdropComponent={renderBackdrop}
			backgroundStyle={{
				backgroundColor: THEME.surface,
				borderTopColor: THEME.border,
				borderTopWidth: 1,
				borderTopLeftRadius: 24,
				borderTopRightRadius: 24,
			}}
			handleIndicatorStyle={{
				backgroundColor: THEME.border,
				width: 44,
				height: 4,
			}}
		>
			<BottomSheetView
				style={{ paddingBottom: Math.max(insets.bottom, 20) + 8 }}
			>
				<View className="gap-5 px-5 pt-2">
					{/* Header */}
					<View className="flex-row items-center justify-between">
						<Text className="text-lg font-semibold text-primary">
							Join Room
						</Text>
						<Pressable
							onPress={() => {
								isPresentedRef.current = false;
								sheetRef.current?.dismiss();
								onClose();
							}}
							className="h-8 w-8 items-center justify-center rounded-full bg-elevated"
						>
							<X size={16} color={THEME.primary} />
						</Pressable>
					</View>

					{/* Room Code */}
					<View className="gap-2">
						<Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
							Room Code
						</Text>
						<BottomSheetTextInput
							placeholder="AB12CD"
							placeholderTextColor={THEME.secondary}
							value={roomCode}
							onChangeText={handleCodeChange}
							autoCapitalize="characters"
							autoCorrect={false}
							maxLength={6}
							returnKeyType="go"
							onSubmitEditing={handleJoin}
							style={{
								backgroundColor: THEME.background,
								borderColor: codeError
									? THEME.danger
									: THEME.border,
								borderWidth: 1,
								borderRadius: 12,
								paddingHorizontal: 16,
								paddingVertical: 14,
								fontSize: 18,
								letterSpacing: 6,
								color: THEME.primary,
								fontFamily: "monospace",
							}}
						/>
						{codeError ? (
							<Text className="text-xs text-[#F87171]">
								{codeError}
							</Text>
						) : (
							<Text className="text-xs text-secondary">
								Ask the host for their 6-character room code.
							</Text>
						)}
					</View>

					{/* Submit */}
					<Pressable
						onPress={handleJoin}
						disabled={isDisabled}
						className={`flex-row items-center justify-center rounded-xl bg-accent px-5 py-3.5 ${
							isDisabled ? "opacity-50" : "active:opacity-80"
						}`}
					>
						{submitting ? (
							<ActivityIndicator size="small" color="#090909" />
						) : (
							<Text className="text-[15px] font-semibold tracking-tight text-[#090909]">
								Join Room
							</Text>
						)}
					</Pressable>
				</View>
			</BottomSheetView>
		</BottomSheetModal>
	);
});
