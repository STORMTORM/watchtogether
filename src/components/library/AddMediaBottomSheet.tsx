import { THEME } from "@/lib/theme";
import { verifyPublicVideoUrl } from "@/services/downloadService";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { X } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface AddMediaBottomSheetProps {
	visible: boolean;
	onClose: () => void;
	onAdd: (input: { title: string; driveUrl: string }) => Promise<unknown>;
}

export const AddMediaBottomSheet = memo(function AddMediaBottomSheet({
	visible,
	onClose,
	onAdd,
}: AddMediaBottomSheetProps) {
	const sheetRef = useRef<BottomSheetModal>(null);
	const isPresentedRef = useRef(false);
	const insets = useSafeAreaInsets();

	const [title, setTitle] = useState("");
	const [driveUrl, setDriveUrl] = useState("");
	const [titleError, setTitleError] = useState<string | null>(null);
	const [urlError, setUrlError] = useState<string | null>(null);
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
		setTitle("");
		setDriveUrl("");
		setTitleError(null);
		setUrlError(null);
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

	const handleSubmit = async () => {
		const trimmedTitle = title.trim();
		const trimmedUrl = driveUrl.trim();

		if (!trimmedTitle) {
			setTitleError("Enter a title");
			return;
		}
		setTitleError(null);

		if (!trimmedUrl || !/^https?:\/\//i.test(trimmedUrl)) {
			setUrlError("Enter a valid Google Drive link (https://...)");
			return;
		}
		setUrlError(null);

		try {
			setSubmitting(true);
			const verification = await verifyPublicVideoUrl(trimmedUrl);
			if (!verification.ok) {
				setUrlError(
					verification.reason ??
						"This link is not publicly accessible.",
				);
				return;
			}

			await onAdd({ title: trimmedTitle, driveUrl: trimmedUrl });
			isPresentedRef.current = false;
			sheetRef.current?.dismiss();
			onClose();
		} catch (err) {
			Alert.alert(
				"Could not add to library",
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
				<View className="gap-4 px-5 pt-2">
					<View className="flex-row items-center justify-between">
						<Text className="text-lg font-semibold text-primary">
							Add to Library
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

					<View className="gap-2">
						<Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
							Title
						</Text>
						<BottomSheetTextInput
							placeholder="e.g. Interstellar"
							placeholderTextColor={THEME.secondary}
							value={title}
							onChangeText={(text) => {
								setTitle(text);
								if (titleError) setTitleError(null);
							}}
							returnKeyType="next"
							style={{
								backgroundColor: THEME.background,
								borderColor: titleError
									? THEME.danger
									: THEME.border,
								borderWidth: 1,
								borderRadius: 12,
								paddingHorizontal: 16,
								paddingVertical: 14,
								fontSize: 15,
								color: THEME.primary,
							}}
						/>
						{titleError ? (
							<Text className="text-xs text-[#F87171]">
								{titleError}
							</Text>
						) : null}
					</View>

					<View className="gap-2">
						<Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
							Google Drive Link
						</Text>
						<BottomSheetTextInput
							placeholder="https://drive.google.com/file/d/..."
							placeholderTextColor={THEME.secondary}
							value={driveUrl}
							onChangeText={(text) => {
								setDriveUrl(text);
								if (urlError) setUrlError(null);
							}}
							autoCapitalize="none"
							autoCorrect={false}
							keyboardType="url"
							returnKeyType="done"
							onSubmitEditing={handleSubmit}
							style={{
								backgroundColor: THEME.background,
								borderColor: urlError
									? THEME.danger
									: THEME.border,
								borderWidth: 1,
								borderRadius: 12,
								paddingHorizontal: 16,
								paddingVertical: 14,
								fontSize: 14,
								color: THEME.primary,
							}}
						/>
						{urlError ? (
							<Text className="text-xs text-[#F87171]">
								{urlError}
							</Text>
						) : null}
					</View>

					<Pressable
						onPress={handleSubmit}
						disabled={submitting}
						className={`flex-row items-center justify-center rounded-xl bg-accent px-5 py-3.5 ${
							submitting ? "opacity-50" : "active:opacity-80"
						}`}
					>
						{submitting ? (
							<ActivityIndicator size="small" color="#090909" />
						) : (
							<Text className="text-[15px] font-semibold tracking-tight text-[#090909]">
								Add to Library
							</Text>
						)}
					</Pressable>
				</View>
			</BottomSheetView>
		</BottomSheetModal>
	);
});
