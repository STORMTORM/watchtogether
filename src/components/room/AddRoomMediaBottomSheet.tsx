import { useLibrary } from "@/hooks/useLibrary";
import { THEME } from "@/lib/theme";
import type { LibraryItem } from "@/types/library";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { Film, Plus, X } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface AddRoomMediaBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  onAddToRoom: (item: LibraryItem) => Promise<void>;
}

export const AddRoomMediaBottomSheet = memo(function AddRoomMediaBottomSheet({
  visible,
  onClose,
  onAddToRoom,
}: AddRoomMediaBottomSheetProps) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const insets = useSafeAreaInsets();
  const { items } = useLibrary();
  const [addingId, setAddingId] = useState<string | null>(null);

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

  const handlePick = async (item: LibraryItem) => {
    try {
      setAddingId(item.id);
      await onAddToRoom(item);
      isPresentedRef.current = false;
      sheetRef.current?.dismiss();
      onClose();
    } catch (err) {
      Alert.alert(
        "Could not add media",
        err instanceof Error ? err.message : "Unknown error"
      );
    } finally {
      setAddingId(null);
    }
  };

  return (
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      enablePanDownToClose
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
        <View className="gap-4 px-5 pt-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-primary">
              Add from Library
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

          {items.length === 0 ? (
            <View className="items-center gap-1.5 rounded-2xl border border-border bg-bg px-4 py-8">
              <Film size={22} color={THEME.secondary} />
              <Text className="text-sm font-medium text-primary">
                Your library is empty
              </Text>
              <Text className="text-center text-xs text-secondary">
                Add movies with a Google Drive link in the Library tab first.
              </Text>
            </View>
          ) : (
            <ScrollView
              style={{ maxHeight: 320 }}
              contentContainerClassName="gap-2"
            >
              {items.map((item) => {
                const isAdding = addingId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      void handlePick(item);
                    }}
                    disabled={Boolean(addingId)}
                    className="flex-row items-center justify-between gap-3 rounded-2xl border border-border bg-bg p-3.5 active:opacity-80"
                  >
                    <View className="flex-1 flex-row items-center gap-3">
                      <View className="h-10 w-10 items-center justify-center rounded-xl bg-elevated">
                        <Film size={18} color={THEME.primary} />
                      </View>
                      <Text
                        className="flex-1 text-sm font-semibold text-primary"
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                    </View>

                    {isAdding ? (
                      <ActivityIndicator size="small" color={THEME.accent} />
                    ) : (
                      <Plus size={18} color={THEME.secondary} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  );
});
