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

const EPISODE_TITLE_RE = /^(.+?)\s+(S\d{2}E\d{2})\s*·\s*(.+)$/;

function parseMediaTitle(rawTitle: string): {
  primary: string;
  secondary: string | null;
} {
  const match = rawTitle.match(EPISODE_TITLE_RE);
  if (!match) {
    return { primary: rawTitle, secondary: null };
  }
  const [, show, code, episodeName] = match;
  return {
    primary: episodeName.trim(),
    secondary: `${show.trim()} · ${code}`,
  };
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
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: Math.max(bottom, 24) }}
      contentContainerClassName="gap-2.5 px-4 pt-3"
    >
      <Pressable
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          onOpenAddMedia();
        }}
        style={{
          borderColor: "rgba(255, 255, 255, 0.1)",
          borderWidth: 0.5,
        }}
        className="mb-0.5 flex-row items-center justify-center gap-1.5 rounded-xl bg-surface py-2.5 active:opacity-75"
      >
        <Plus size={15} color={THEME.primary} />
        <Text className="text-[13px] font-medium text-primary">
          Add from Library
        </Text>
      </Pressable>

      {media.length === 0 ? (
        <View className="items-center gap-2 py-16">
          <Film
            size={22}
            strokeWidth={1.6}
            color="rgba(255, 255, 255, 0.35)"
          />
          <Text className="text-xs font-medium text-secondary/75">
            No media in this room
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
          const isPaused = dl?.status === "paused";
          const isError = dl?.status === "error";
          const pct = dl ? Math.round(dl.progress * 100) : 0;
          const canRemove =
            isHost || item.added_by_guest_id === currentGuestId;

          const { primary, secondary } = parseMediaTitle(item.title);
          const metaLine = isError
            ? (dl?.errorMessage ?? "Download failed")
            : secondary ?? (isSelected ? "Now playing" : item.added_by_username);

          const downloadLabel = isDownloaded
            ? "Saved"
            : isDownloading
              ? `${pct}%`
              : isPaused
                ? `${pct}%`
                : isError
                  ? "Retry"
                  : "Download";

          return (
            <View
              key={item.id}
              style={{
                backgroundColor: isSelected ? "#18181B" : THEME.surface,
                borderColor: isSelected
                  ? "rgba(255, 255, 255, 0.22)"
                  : "rgba(255, 255, 255, 0.08)",
                borderWidth: 0.5,
              }}
              className="gap-3 rounded-2xl p-3.5"
            >
              <View className="flex-row items-start justify-between gap-2.5">
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text
                    className="text-[15px] font-semibold leading-[20px] text-primary"
                    numberOfLines={1}
                  >
                    {primary}
                  </Text>
                  <Text
                    className={`text-[12px] ${
                      isError
                        ? "text-[#F87171]"
                        : isSelected
                          ? "text-primary/70"
                          : "text-secondary/75"
                    }`}
                    numberOfLines={1}
                  >
                    {metaLine}
                  </Text>
                </View>

                {canRemove ? (
                  <Pressable
                    onPress={() => onRemoveMedia(item)}
                    hitSlop={8}
                    accessibilityLabel="Remove Media"
                    className="-mr-1 -mt-0.5 h-8 w-8 shrink-0 items-center justify-center active:opacity-60"
                  >
                    <Trash2 size={15} color="rgba(255, 255, 255, 0.4)" />
                  </Pressable>
                ) : null}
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
                    disabled={isSelected}
                    accessibilityLabel={isSelected ? "Playing" : "Play Media"}
                    style={{
                      backgroundColor: isSelected
                        ? "rgba(255, 255, 255, 0.08)"
                        : THEME.primary,
                    }}
                    className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl px-3 active:opacity-80"
                  >
                    <Play
                      size={12}
                      color={isSelected ? THEME.primary : "#090909"}
                      fill={isSelected ? THEME.primary : "#090909"}
                    />
                    <Text
                      className={`text-xs font-semibold ${
                        isSelected ? "text-primary/80" : "text-[#090909]"
                      }`}
                    >
                      {isSelected ? "Playing" : "Play"}
                    </Text>
                  </Pressable>
                ) : isSelected ? (
                  <View
                    style={{ backgroundColor: "rgba(255, 255, 255, 0.08)" }}
                    className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl px-3"
                  >
                    <Play
                      size={12}
                      color={THEME.primary}
                      fill={THEME.primary}
                    />
                    <Text className="text-xs font-semibold text-primary/80">
                      Playing
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(
                      Haptics.ImpactFeedbackStyle.Light
                    ).catch(() => {});
                    if (isDownloading && dl) {
                      onPauseDownload(dl.id);
                    } else if ((isPaused || isError) && dl) {
                      onResumeDownload(dl.id);
                    } else if (!isDownloaded) {
                      onDownloadMedia(item);
                    }
                  }}
                  disabled={isDownloaded}
                  accessibilityLabel={downloadLabel}
                  style={{
                    backgroundColor: isDownloaded
                      ? "rgba(52, 211, 153, 0.1)"
                      : isError
                        ? "rgba(248, 113, 113, 0.1)"
                        : "rgba(255, 255, 255, 0.06)",
                    borderColor: isDownloaded
                      ? "rgba(52, 211, 153, 0.22)"
                      : isError
                        ? "rgba(248, 113, 113, 0.25)"
                        : "rgba(255, 255, 255, 0.1)",
                    borderWidth: 0.5,
                  }}
                  className="relative h-9 flex-1 flex-row items-center justify-center gap-1.5 overflow-hidden rounded-xl px-3 active:opacity-80"
                >
                  {(isDownloading || isPaused) && pct > 0 ? (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        top: 0,
                        bottom: 0,
                        left: 0,
                        width: `${pct}%`,
                        backgroundColor: isDownloading
                          ? "rgba(255, 255, 255, 0.2)"
                          : "rgba(255, 255, 255, 0.1)",
                      }}
                    />
                  ) : null}
                  {isDownloading ? (
                    <Pause size={13} color={THEME.primary} />
                  ) : isPaused || isError ? (
                    <RotateCw
                      size={13}
                      color={isError ? "#F87171" : THEME.primary}
                    />
                  ) : isDownloaded ? (
                    <Check size={13} color={THEME.success} />
                  ) : (
                    <Download size={13} color={THEME.primary} />
                  )}
                  <Text
                    className={`text-xs font-semibold tabular-nums ${
                      isDownloaded
                        ? "text-[#34D399]"
                        : isError
                          ? "text-[#F87171]"
                          : "text-primary"
                    }`}
                  >
                    {downloadLabel}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
