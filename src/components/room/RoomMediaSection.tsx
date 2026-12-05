import { THEME } from "@/lib/theme";
import type { LocalDownloadItem } from "@/services/downloadService";
import type { Room, RoomMediaItem } from "@/types/room";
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
        onPress={onOpenAddMedia}
        className="flex-row items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface py-3.5 active:opacity-80"
      >
        <Plus size={17} color={THEME.primary} />
        <Text className="text-sm font-semibold text-primary">
          Add from Library
        </Text>
      </Pressable>

      {media.length === 0 ? (
        <View className="items-center gap-1.5 rounded-2xl border border-border bg-surface px-4 py-8">
          <Film size={22} color={THEME.secondary} />
          <Text className="text-sm font-medium text-primary">
            No media in this room yet
          </Text>
          <Text className="text-center text-xs text-secondary">
            Anyone in the room can add media from their library.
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
              className={`gap-3 rounded-2xl border p-3.5 ${
                isSelected
                  ? "border-accent bg-elevated"
                  : "border-border bg-surface"
              }`}
            >
              <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-elevated">
                  <Film
                    size={18}
                    color={isSelected ? THEME.accent : THEME.secondary}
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
                {isHost ? (
                  <Pressable
                    onPress={() => onPlayMedia(item)}
                    accessibilityLabel="Play Media"
                    style={{ flex: 1 }}
                    className={`h-9 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-xl px-3 ${
                      isSelected ? "bg-bg" : "bg-accent active:opacity-80"
                    }`}
                  >
                    <Play
                      size={13}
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
                    style={{ flex: 1 }}
                    className="h-9 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-xl bg-bg px-3"
                  >
                    <Play
                      size={12}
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
                  style={{ flex: 1 }}
                  className={`h-9 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-xl border px-3 ${
                    isDownloaded
                      ? "border-[#1E4637] bg-[#12271F]"
                      : "border-border bg-elevated"
                  } active:opacity-80`}
                >
                  {isDownloading ? (
                    <Pause size={14} color={THEME.primary} />
                  ) : isPausedOrError ? (
                    <RotateCw size={14} color={THEME.primary} />
                  ) : isDownloaded ? (
                    <Check size={14} color={THEME.success} />
                  ) : (
                    <Download size={14} color={THEME.primary} />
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
                    className="h-9 w-9 items-center justify-center rounded-xl border border-border bg-bg active:opacity-80"
                  >
                    <Trash2 size={15} color={THEME.secondary} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
