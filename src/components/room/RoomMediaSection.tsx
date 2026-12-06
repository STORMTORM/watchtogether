import { THEME } from "@/lib/theme";
import type { LocalDownloadItem } from "@/services/downloadService";
import type { Room, RoomMediaItem } from "@/types/room";
import * as Haptics from "expo-haptics";
import {
  Check,
  Download,
  Film,
  Pause,
  Play,
  Plus,
  RotateCw,
  Trash2,
} from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface RoomMediaSectionProps {
  room: Room;
  media: RoomMediaItem[];
  downloads: LocalDownloadItem[];
  isHost: boolean;
  canControlMedia: boolean;
  currentGuestId?: string;
  onOpenAddMedia: () => void;
  onPlayMedia: (item: RoomMediaItem) => void;
  onDownloadMedia: (item: RoomMediaItem) => void;
  onPauseDownload: (downloadId: string) => void;
  onResumeDownload: (downloadId: string) => void;
  onRemoveMedia: (item: RoomMediaItem) => void;
}

export function RoomMediaSection({
  room,
  media,
  downloads,
  isHost,
  canControlMedia,
  currentGuestId,
  onOpenAddMedia,
  onPlayMedia,
  onDownloadMedia,
  onPauseDownload,
  onResumeDownload,
  onRemoveMedia,
}: RoomMediaSectionProps) {
  const { bottom } = useSafeAreaInsets();

  const downloadByUrl = useMemo(() => {
    const map = new Map<string, LocalDownloadItem>();
    for (const dl of downloads) {
      map.set(dl.sourceUrl, dl);
    }
    return map;
  }, [downloads]);

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ paddingBottom: Math.max(bottom, 20) }}
      contentContainerClassName="gap-3 px-4 py-4"
    >
      <Pressable
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          onOpenAddMedia();
        }}
        style={{
          backgroundColor: "rgba(255, 255, 255, 0.06)",
          borderColor: "rgba(255, 255, 255, 0.08)",
          borderWidth: 0.5,
        }}
        className="flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 active:opacity-75"
      >
        <Plus size={15} color={THEME.primary} />
        <Text className="text-[13px] font-semibold text-primary">
          Add from Library
        </Text>
      </Pressable>

      {media.length === 0 ? (
        <View className="items-center gap-1.5 py-12">
          <Film size={20} color={THEME.secondary} strokeWidth={1.75} />
          <Text className="text-sm font-medium text-primary">
            No media in this room
          </Text>
          <Text className="text-center text-xs text-secondary">
            Add a video from your library to watch together.
          </Text>
        </View>
      ) : (
        media.map((item) => {
          const isSelected =
            room.selected_media_id === item.id ||
            room.selected_media_title === item.title;

          const dl = downloadByUrl.get(item.drive_url);
          const isDownloaded = dl?.status === "completed";
          const isDownloading = dl?.status === "downloading";
          const isPausedOrError =
            dl?.status === "paused" || dl?.status === "error";
          const pct = dl ? Math.round(dl.progress * 100) : 0;
          const showProgressEdge =
            (isDownloading || dl?.status === "paused") && pct > 0;
          const canRemove =
            isHost || item.added_by_guest_id === currentGuestId;

          const downloadLabel = isDownloaded
            ? "Downloaded"
            : isDownloading
              ? `Pause ${pct}%`
              : dl?.status === "paused"
                ? `Resume ${pct}%`
                : dl?.status === "error"
                  ? "Retry"
                  : "Download";

          return (
            <View
              key={item.id}
              style={{
                backgroundColor: isSelected ? "#1A1A1D" : THEME.surface,
                borderColor: isSelected
                  ? "rgba(255, 255, 255, 0.2)"
                  : "rgba(255, 255, 255, 0.07)",
                borderWidth: 0.5,
              }}
              className="overflow-hidden rounded-2xl"
            >
              <View className="gap-3 p-3.5">
                <View className="flex-row items-center gap-3">
                  <View
                    style={{
                      backgroundColor: isSelected
                        ? "rgba(255, 255, 255, 0.1)"
                        : "rgba(255, 255, 255, 0.05)",
                    }}
                    className="h-9 w-9 items-center justify-center rounded-xl"
                  >
                    <Film
                      size={16}
                      color={isSelected ? THEME.primary : THEME.secondary}
                    />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text
                      className="text-sm font-semibold text-primary"
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      className={`text-xs ${
                        dl?.status === "error"
                          ? "text-[#F87171]"
                          : "text-secondary"
                      }`}
                      numberOfLines={1}
                    >
                      {dl?.status === "error"
                        ? dl.errorMessage ?? "Download error"
                        : `Added by ${item.added_by_username}`}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center gap-2">
                  {canControlMedia ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.impactAsync(
                          Haptics.ImpactFeedbackStyle.Light
                        ).catch(() => {});
                        onPlayMedia(item);
                      }}
                      accessibilityLabel="Play Media"
                      style={{
                        flex: 1,
                        backgroundColor: isSelected
                          ? "rgba(255, 255, 255, 0.08)"
                          : THEME.accent,
                      }}
                      className="h-9 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-xl px-3 active:opacity-80"
                    >
                      <Play
                        size={12}
                        color={isSelected ? THEME.primary : "#090909"}
                        fill={isSelected ? THEME.primary : "#090909"}
                      />
                      <Text
                        className={`text-xs font-semibold ${
                          isSelected ? "text-primary" : "text-[#090909]"
                        }`}
                      >
                        {isSelected ? "Playing" : "Play"}
                      </Text>
                    </Pressable>
                  ) : isSelected ? (
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: "rgba(255, 255, 255, 0.08)",
                      }}
                      className="h-9 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-xl px-3"
                    >
                      <Play
                        size={11}
                        color={THEME.primary}
                        fill={THEME.primary}
                      />
                      <Text className="text-xs font-semibold text-primary">
                        Playing
                      </Text>
                    </View>
                  ) : null}

                  <Pressable
                    onPress={() => {
                      if (isDownloading && dl) {
                        onPauseDownload(dl.id);
                      } else if (isPausedOrError && dl) {
                        onResumeDownload(dl.id);
                      } else if (!isDownloaded) {
                        onDownloadMedia(item);
                      }
                    }}
                    disabled={isDownloaded}
                    accessibilityLabel={downloadLabel}
                    style={{
                      flex: 1,
                      backgroundColor: isDownloaded
                        ? "rgba(52, 211, 153, 0.1)"
                        : "rgba(255, 255, 255, 0.06)",
                      borderColor: isDownloaded
                        ? "rgba(52, 211, 153, 0.25)"
                        : "rgba(255, 255, 255, 0.08)",
                      borderWidth: 0.5,
                    }}
                    className="h-9 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-xl px-3 active:opacity-80"
                  >
                    {isDownloading ? (
                      <Pause size={13} color={THEME.primary} />
                    ) : isPausedOrError ? (
                      <RotateCw size={13} color={THEME.primary} />
                    ) : isDownloaded ? (
                      <Check size={13} color={THEME.success} />
                    ) : (
                      <Download size={13} color={THEME.primary} />
                    )}
                    <Text
                      className={`text-xs font-semibold ${
                        isDownloaded ? "text-[#34D399]" : "text-primary"
                      }`}
                    >
                      {downloadLabel}
                    </Text>
                  </Pressable>

                  {canRemove ? (
                    <Pressable
                      onPress={() => onRemoveMedia(item)}
                      accessibilityLabel="Remove Media"
                      style={{
                        backgroundColor: "rgba(255, 255, 255, 0.05)",
                      }}
                      className="h-9 w-9 items-center justify-center rounded-xl active:opacity-75"
                    >
                      <Trash2 size={14} color={THEME.secondary} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {showProgressEdge ? (
                <View className="h-0.5 w-full bg-white/10">
                  <View
                    className="h-full bg-accent"
                    style={{ width: `${pct}%` }}
                  />
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
