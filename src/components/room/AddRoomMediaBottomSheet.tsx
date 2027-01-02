import { useCatalogTitleDetails, useCatalogTitles } from "@/hooks/useCatalog";
import { useLibrary } from "@/hooks/useLibrary";
import { THEME } from "@/lib/theme";
import type { CatalogTitle } from "@/types/catalog";
import type { LibraryItem } from "@/types/library";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { Image } from "expo-image";
import { ChevronLeft, ChevronRight, Film, Plus, X } from "lucide-react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  const { data: catalogTitles = [] } = useCatalogTitles();

  const [selectedSeries, setSelectedSeries] = useState<CatalogTitle | null>(
    null
  );
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const { data: seriesDetails, isLoading: isLoadingEpisodes } =
    useCatalogTitleDetails(selectedSeries?.id);

  const episodes = seriesDetails?.episodes;
  const seasons = useMemo(() => {
    const list = episodes ?? [];
    return Array.from(new Set(list.map((e) => e.season_number))).sort(
      (a, b) => a - b
    );
  }, [episodes]);

  const activeSeason =
    selectedSeason !== null && seasons.includes(selectedSeason)
      ? selectedSeason
      : (seasons[0] ?? 1);

  const visibleEpisodes = useMemo(
    () => (episodes ?? []).filter((e) => e.season_number === activeSeason),
    [episodes, activeSeason]
  );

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

  const resetAndClose = useCallback(() => {
    setSelectedSeries(null);
    setSelectedSeason(null);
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
      setSelectedSeries(null);
      setSelectedSeason(null);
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

  const isEmpty = catalogTitles.length === 0 && items.length === 0;

  return (
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      enablePanDownToClose
      onDismiss={resetAndClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{
        backgroundColor: THEME.surface,
        borderTopColor: THEME.border,
        borderTopWidth: 0.5,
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
        <View className="gap-3 px-5 pt-2">
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
              {selectedSeries ? (
                <Pressable
                  onPress={() => {
                    setSelectedSeries(null);
                    setSelectedSeason(null);
                  }}
                  hitSlop={8}
                  accessibilityLabel="Back to library"
                  className="-ml-1 h-8 w-8 items-center justify-center rounded-full active:opacity-65"
                >
                  <ChevronLeft size={20} color={THEME.primary} />
                </Pressable>
              ) : null}
              <Text
                className="flex-1 text-lg font-semibold text-primary"
                numberOfLines={1}
              >
                {selectedSeries ? selectedSeries.title : "Add from Library"}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setSelectedSeries(null);
                setSelectedSeason(null);
                isPresentedRef.current = false;
                sheetRef.current?.dismiss();
                onClose();
              }}
              hitSlop={8}
              className="h-8 w-8 items-center justify-center rounded-full active:opacity-65"
            >
              <X size={18} color={THEME.secondary} />
            </Pressable>
          </View>

          {selectedSeries ? (
            <>
              {isLoadingEpisodes ? (
                <View className="items-center py-10">
                  <ActivityIndicator size="small" color={THEME.secondary} />
                </View>
              ) : (
                <>
                  {seasons.length > 0 ? (
                    <View
                      style={{
                        borderBottomColor: "rgba(255, 255, 255, 0.08)",
                        borderBottomWidth: 0.5,
                      }}
                    >
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerClassName="gap-5"
                      >
                        {seasons.map((season) => {
                          const active = season === activeSeason;
                          return (
                            <Pressable
                              key={season}
                              onPress={() => setSelectedSeason(season)}
                              className="pb-2 pt-0.5 active:opacity-75"
                            >
                              <Text
                                className={`text-xs font-semibold ${
                                  active ? "text-primary" : "text-secondary/70"
                                }`}
                              >
                                Season {season}
                              </Text>
                              {active ? (
                                <View className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-primary" />
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  ) : null}

                  <ScrollView
                    style={{ maxHeight: 340 }}
                    showsVerticalScrollIndicator={false}
                  >
                    {visibleEpisodes.length === 0 ? (
                      <Text className="py-8 text-center text-xs text-secondary">
                        No episodes available
                      </Text>
                    ) : (
                      visibleEpisodes.map((ep, index) => {
                        const epLabel = `${selectedSeries.title} S${String(
                          ep.season_number
                        ).padStart(2, "0")}E${String(
                          ep.episode_number
                        ).padStart(2, "0")} · ${ep.episode_title}`.slice(0, 120);
                        const isAdding = addingId === ep.id;
                        return (
                          <Pressable
                            key={ep.id}
                            disabled={Boolean(addingId)}
                            onPress={() => {
                              void handlePick({
                                id: ep.id,
                                title: epLabel,
                                driveUrl: ep.drive_url,
                                createdAt: ep.created_at,
                              });
                            }}
                            style={
                              index > 0
                                ? {
                                    borderTopColor: "rgba(255, 255, 255, 0.06)",
                                    borderTopWidth: 0.5,
                                  }
                                : undefined
                            }
                            className="flex-row items-center gap-3 py-3 active:opacity-75"
                          >
                            <View className="min-w-0 flex-1 gap-0.5">
                              <Text className="text-[11px] tabular-nums text-secondary/70">
                                Ep {ep.episode_number}
                              </Text>
                              <Text
                                className="text-sm font-medium text-primary"
                                numberOfLines={1}
                              >
                                {ep.episode_title}
                              </Text>
                            </View>
                            {isAdding ? (
                              <ActivityIndicator
                                size="small"
                                color={THEME.primary}
                              />
                            ) : (
                              <Plus size={18} color={THEME.secondary} />
                            )}
                          </Pressable>
                        );
                      })
                    )}
                  </ScrollView>
                </>
              )}
            </>
          ) : isEmpty ? (
            <View className="items-center gap-1.5 py-10">
              <Film size={22} color={THEME.secondary} />
              <Text className="text-sm font-medium text-primary">
                Your library is empty
              </Text>
              <Text className="text-center text-xs text-secondary">
                Add videos in the Library tab first.
              </Text>
            </View>
          ) : (
            <ScrollView
              style={{ maxHeight: 360 }}
              showsVerticalScrollIndicator={false}
            >
              {catalogTitles.map((entry, index) => {
                const isAdding = addingId === entry.id;
                const isSeries = entry.type === "series";
                return (
                  <Pressable
                    key={`catalog:${entry.id}`}
                    disabled={Boolean(addingId)}
                    onPress={() => {
                      if (isSeries) {
                        setSelectedSeries(entry);
                        setSelectedSeason(null);
                        return;
                      }
                      if (entry.drive_url) {
                        void handlePick({
                          id: entry.id,
                          title: entry.title,
                          driveUrl: entry.drive_url,
                          createdAt: entry.created_at,
                        });
                      }
                    }}
                    style={
                      index > 0
                        ? {
                            borderTopColor: "rgba(255, 255, 255, 0.06)",
                            borderTopWidth: 0.5,
                          }
                        : undefined
                    }
                    className="flex-row items-center gap-3 py-2.5 active:opacity-75"
                  >
                    <View
                      style={{ width: 34, height: 50 }}
                      className="shrink-0 overflow-hidden rounded-md bg-bg"
                    >
                      {entry.poster_url ? (
                        <Image
                          source={{ uri: entry.poster_url }}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
                        />
                      ) : (
                        <View className="flex-1 items-center justify-center">
                          <Film size={14} color={THEME.secondary} />
                        </View>
                      )}
                    </View>

                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text
                        className="text-sm font-medium text-primary"
                        numberOfLines={1}
                      >
                        {entry.title}
                      </Text>
                      <Text className="text-[11px] text-secondary/75">
                        {isSeries ? "Series" : "Movie"}
                        {entry.year ? ` · ${entry.year}` : ""}
                      </Text>
                    </View>

                    {isAdding ? (
                      <ActivityIndicator size="small" color={THEME.primary} />
                    ) : isSeries ? (
                      <ChevronRight size={18} color={THEME.secondary} />
                    ) : (
                      <Plus size={18} color={THEME.secondary} />
                    )}
                  </Pressable>
                );
              })}

              {items.map((item, index) => {
                const isAdding = addingId === item.id;
                const hasTopBorder = catalogTitles.length > 0 || index > 0;
                return (
                  <Pressable
                    key={`local:${item.id}`}
                    disabled={Boolean(addingId)}
                    onPress={() => {
                      void handlePick(item);
                    }}
                    style={
                      hasTopBorder
                        ? {
                            borderTopColor: "rgba(255, 255, 255, 0.06)",
                            borderTopWidth: 0.5,
                          }
                        : undefined
                    }
                    className="flex-row items-center gap-3 py-2.5 active:opacity-75"
                  >
                    <View
                      style={{ width: 34, height: 50 }}
                      className="shrink-0 items-center justify-center rounded-md bg-bg"
                    >
                      <Film size={14} color={THEME.secondary} />
                    </View>

                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text
                        className="text-sm font-medium text-primary"
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text className="text-[11px] text-secondary/75">
                        Video
                      </Text>
                    </View>

                    {isAdding ? (
                      <ActivityIndicator size="small" color={THEME.primary} />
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
