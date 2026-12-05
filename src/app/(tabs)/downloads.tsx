import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { useDownloads } from "@/hooks/useDownloads";
import { THEME } from "@/lib/theme";
import {
  formatBytes,
  formatEta,
  type LocalDownloadItem,
} from "@/services/downloadService";
import {
  CheckCircle2,
  Download,
  HardDrive,
  Pause,
  Play,
  RotateCw,
  Trash2,
} from "lucide-react-native";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function DownloadsScreen() {
  const {
    downloads,
    storage,
    pauseDownload,
    resumeDownload,
    deleteDownload,
  } = useDownloads();

  const totalKnown = storage.usedByAppBytes + storage.availableBytes;
  const usedRatio =
    totalKnown > 0 ? Math.min(1, storage.usedByAppBytes / totalKnown) : 0;

  const handleDelete = (item: LocalDownloadItem) => {
    Alert.alert("Delete Video", `Delete "${item.title}" from your device?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deleteDownload(item.id);
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1 }} className="bg-bg">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-5 pb-10 pt-4"
      >
        <View className="gap-1">
          <Text className="text-3xl font-bold tracking-tight text-primary">
            Downloads
          </Text>
          <Text className="text-sm text-secondary">
            Videos stored locally on this device
          </Text>
        </View>

        {/* Storage Overview */}
        <SurfaceCard className="gap-3">
          <View className="flex-row items-center gap-2.5">
            <HardDrive size={17} color={THEME.primary} />
            <Text className="text-sm font-semibold text-primary">
              Device Storage
            </Text>
          </View>

          <View className="h-2 overflow-hidden rounded-full bg-elevated">
            <View
              className="h-full rounded-full bg-accent"
              style={{ width: `${Math.max(usedRatio * 100, downloads.length > 0 ? 3 : 0)}%` }}
            />
          </View>

          <View className="flex-row justify-between">
            <Text className="text-xs text-secondary">
              {formatBytes(storage.usedByAppBytes)} used by WatchTogether
            </Text>
            <Text className="text-xs text-secondary">
              {formatBytes(storage.availableBytes)} free
            </Text>
          </View>
        </SurfaceCard>

        {/* Transfers */}
        <View className="gap-3">
          <Text className="text-xs font-semibold uppercase tracking-wider text-secondary">
            Files ({downloads.length})
          </Text>

          {downloads.length === 0 ? (
            <SurfaceCard className="items-center gap-2 py-8">
              <Download size={22} color={THEME.secondary} />
              <Text className="text-sm font-medium text-primary">
                No downloaded videos yet
              </Text>
              <Text className="text-center text-xs text-secondary">
                Download a video from a room’s Media tab to watch in sync.
              </Text>
            </SurfaceCard>
          ) : (
            downloads.map((item) => {
              const pct = Math.round(item.progress * 100);
              const etaLabel =
                item.status === "downloading"
                  ? formatEta(item.etaSeconds)
                  : null;
              const sizeText =
                item.totalBytes > 0
                  ? `${formatBytes(item.bytesWritten)} of ${formatBytes(item.totalBytes)} (${pct}%)${etaLabel ? ` • ${etaLabel}` : ""}`
                  : item.bytesWritten > 0
                    ? `${formatBytes(item.bytesWritten)} downloaded`
                    : item.status === "error"
                      ? item.errorMessage ?? "Download failed"
                      : "Starting...";

              return (
                <SurfaceCard key={item.id} className="gap-3">
                  <View className="flex-row items-start justify-between gap-3">
                    <View className="flex-1 gap-1">
                      <Text
                        className="text-[15px] font-semibold text-primary"
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text
                        className={`text-xs ${
                          item.status === "error"
                            ? "text-[#F87171]"
                            : "text-secondary"
                        }`}
                        numberOfLines={2}
                      >
                        {sizeText}
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-2">
                      {item.status === "completed" ? (
                        <View className="h-9 w-9 items-center justify-center rounded-xl bg-[#12271F]">
                          <CheckCircle2 size={16} color={THEME.success} />
                        </View>
                      ) : item.status === "downloading" ? (
                        <Pressable
                          onPress={() => {
                            void pauseDownload(item.id);
                          }}
                          className="h-9 w-9 items-center justify-center rounded-xl bg-elevated active:opacity-80"
                        >
                          <Pause size={16} color={THEME.primary} />
                        </Pressable>
                      ) : item.status === "paused" ? (
                        <Pressable
                          onPress={() => {
                            void resumeDownload(item.id);
                          }}
                          className="h-9 w-9 items-center justify-center rounded-xl bg-elevated active:opacity-80"
                        >
                          <Play size={16} color={THEME.primary} />
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => {
                            void resumeDownload(item.id);
                          }}
                          className="h-9 w-9 items-center justify-center rounded-xl bg-elevated active:opacity-80"
                        >
                          <RotateCw size={16} color={THEME.primary} />
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => handleDelete(item)}
                        className="h-9 w-9 items-center justify-center rounded-xl border border-border bg-bg active:opacity-80"
                      >
                        <Trash2 size={15} color={THEME.secondary} />
                      </Pressable>
                    </View>
                  </View>

                  {item.status !== "completed" ? (
                    <View className="h-1.5 overflow-hidden rounded-full bg-elevated">
                      <View
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${pct}%` }}
                      />
                    </View>
                  ) : null}
                </SurfaceCard>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
