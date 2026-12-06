import { useIdentity } from "@/hooks/useIdentity";
import { THEME } from "@/lib/theme";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface EditUsernameBottomSheetProps {
  visible: boolean;
  onClose: () => void;
}

export const EditUsernameBottomSheet = memo(function EditUsernameBottomSheet({
  visible,
  onClose,
}: EditUsernameBottomSheetProps) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const insets = useSafeAreaInsets();
  const { username, updateUsername } = useIdentity();

  const [draft, setDraft] = useState(username ?? "");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setDraft(username ?? "");
      setErrorText(null);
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
  }, [visible, username]);

  const handleDismiss = useCallback(() => {
    isPresentedRef.current = false;
    setErrorText(null);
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
    []
  );

  const trimmed = draft.trim();
  const canSave =
    trimmed.length >= 2 && trimmed !== (username ?? "") && !submitting;

  const handleSave = async () => {
    if (trimmed.length < 2) {
      setErrorText("Username must be at least 2 characters.");
      return;
    }
    if (trimmed.length > 24) {
      setErrorText("Username must be 24 characters or fewer.");
      return;
    }
    if (trimmed === username) {
      onClose();
      return;
    }

    try {
      setSubmitting(true);
      setErrorText(null);
      await updateUsername(trimmed);
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
      isPresentedRef.current = false;
      sheetRef.current?.dismiss();
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "Could not update username."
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
          <View className="gap-1">
            <Text className="text-xl font-semibold text-primary">
              Edit Username
            </Text>
            <Text className="text-xs text-secondary">
              Shown to others in rooms and chat
            </Text>
          </View>

          <View className="gap-2">
            <BottomSheetTextInput
              placeholder="Enter a username"
              placeholderTextColor={THEME.secondary}
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                if (errorText) setErrorText(null);
              }}
              maxLength={24}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleSave();
              }}
              style={{
                backgroundColor: THEME.background,
                borderColor: errorText ? THEME.danger : THEME.border,
                borderWidth: 1,
                borderRadius: 12,
                paddingHorizontal: 16,
                paddingVertical: 16,
                fontSize: 15,
                color: THEME.primary,
              }}
            />
            {errorText ? (
              <Text className="text-xs text-[#F87171]">{errorText}</Text>
            ) : null}
          </View>

          <Pressable
            onPress={() => {
              void handleSave();
            }}
            disabled={!canSave}
            className={`flex-row items-center justify-center rounded-xl py-3.5 ${
              canSave ? "bg-accent active:opacity-80" : "bg-elevated"
            }`}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#090909" />
            ) : (
              <Text
                className={`text-[15px] font-semibold tracking-tight ${
                  canSave ? "text-[#090909]" : "text-secondary"
                }`}
              >
                Save Username
              </Text>
            )}
          </Pressable>
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  );
});
