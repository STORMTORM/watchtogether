import { queryKeys } from "@/hooks/queryKeys";
import { isSupabaseConfigured } from "@/lib/supabase";
import { THEME } from "@/lib/theme";
import { createRoom, fetchRoomDetails } from "@/services/roomService";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Lock } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface CreateRoomBottomSheetProps {
	visible: boolean;
	onClose: () => void;
}

export const CreateRoomBottomSheet = memo(function CreateRoomBottomSheet({
	visible,
	onClose,
}: CreateRoomBottomSheetProps) {
	const sheetRef = useRef<BottomSheetModal>(null);
	const isPresentedRef = useRef(false);
	const insets = useSafeAreaInsets();
	const queryClient = useQueryClient();

	const [name, setName] = useState("");
	const [isPrivate, setIsPrivate] = useState(true);
	const [nameError, setNameError] = useState<string | null>(null);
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
		setName("");
		setIsPrivate(true);
		setNameError(null);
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

	const handleCreate = async () => {
		const trimmed = name.trim();
		if (!trimmed) {
			setNameError("Enter a room name");
			return;
		}
		setNameError(null);

		if (!isSupabaseConfigured) {
			Alert.alert(
				"Supabase not configured",
				"Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env first.",
			);
			return;
		}

		try {
			setSubmitting(true);
			const room = await createRoom({
				name: trimmed,
				isPublic: !isPrivate,
			});
			await Promise.all([
				queryClient.invalidateQueries({
					queryKey: queryKeys.publicRooms,
				}),
				queryClient.invalidateQueries({
					queryKey: queryKeys.joinedRooms,
				}),
			]);
			await queryClient.fetchQuery({
				queryKey: queryKeys.roomDetails(room.id),
				queryFn: () => fetchRoomDetails(room.id),
			});
			isPresentedRef.current = false;
			sheetRef.current?.dismiss();
			onClose();
			setTimeout(() => {
				router.push(`/room/${room.id}`);
			}, 180);
		} catch (err) {
			Alert.alert(
				"Failed to create room",
				err instanceof Error ? err.message : "Unknown error",
			);
		} finally {
			setSubmitting(false);
		}
	};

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
				<View className="gap-2 px-5 pt-2">
					{/* Header */}
					<View className="flex-row items-center justify-between pb-2">
						<Text className="text-xl font-semibold text-primary">
							Create Room
						</Text>
					</View>

					{/* Room Name */}
					<View className="gap-2">
						{/* <Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
							Room Name
						</Text> */}
						<BottomSheetTextInput
							placeholder="e.g. Friday Night Sci-Fi"
							placeholderTextColor={THEME.secondary}
							value={name}
							onChangeText={(text) => {
								setName(text);
								if (nameError) setNameError(null);
							}}
							maxLength={80}
							returnKeyType="done"
							onSubmitEditing={handleCreate}
							style={{
								backgroundColor: THEME.background,
								borderColor: nameError
									? THEME.danger
									: THEME.border,
								borderWidth: 1,
								borderRadius: 12,
								paddingHorizontal: 16,
								paddingVertical: 16,
								fontSize: 15,
								color: THEME.primary,
							}}
						/>
						{nameError ? (
							<Text className="text-xs text-[#F87171]">
								{nameError}
							</Text>
						) : null}
					</View>

					{/* Private Room Toggle */}
					<View className="flex-row items-center justify-between gap-4 rounded-2xl border border-border bg-bg p-2">
						<View className="flex-1 flex-row items-center gap-3">
							<View className="h-9 w-9 items-center justify-center rounded-xl bg-elevated">
								<Lock size={17} color={THEME.accent} />
							</View>
							<View className="flex-1 gap-0.5">
								<Text className="text-sm font-semibold text-primary">
									Private Room
								</Text>
							</View>
						</View>
						<Switch
							value={isPrivate}
							onValueChange={setIsPrivate}
							trackColor={{
								false: "#262626",
								true: THEME.accent,
							}}
							thumbColor={isPrivate ? "#090909" : "#F5F5F5"}
						/>
					</View>

					{/* Submit */}
					<Pressable
						onPress={handleCreate}
						disabled={submitting}
						className={`flex-row items-center justify-center rounded-xl bg-accent px-5 py-3.5 ${
							submitting ? "opacity-50" : "active:opacity-80"
						}`}
					>
						{submitting ? (
							<ActivityIndicator size="small" color="#090909" />
						) : (
							<Text className="text-[15px] font-semibold tracking-tight text-[#090909]">
								Create Room
							</Text>
						)}
					</Pressable>
				</View>
			</BottomSheetView>
		</BottomSheetModal>
	);
});
