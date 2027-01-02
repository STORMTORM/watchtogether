import { useDownloads } from "@/hooks/useDownloads";
import { THEME } from "@/lib/theme";
import {
  formatBytes,
  formatEta,
  type LocalDownloadItem,
} from "@/services/downloadService";
import {
  Check,
  Download,
  Pause,
  Play,
  RotateCw,
  Trash2,
} from "lucide-react-native";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function DownloadsScreen() {
  const { downloads, storage, pauseDownload, resumeDownload, deleteDownload } =
    useDownloads();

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
      <View className="bg-bg px-5 pb-4 pt-4">
        <Text className="text-3xl font-bold tracking-tight text-primary">
          Downloads
        </Text>

        <View className="mt-4 gap-2">
          <View className="h-[3px] overflow-hidden rounded-full bg-white/[0.08]">
            <View
              className="h-full rounded-full bg-primary"
              style={{
                width: `${Math.max(usedRatio * 100, downloads.length > 0 ? 2 : 0)}%`,
              }}
            />
          </View>
          <View className="flex-row items-center justify-between">
            <Text className="text-[11px] tabular-nums text-secondary/75">
              {formatBytes(storage.usedByAppBytes)} used
            </Text>
            <Text className="text-[11px] tabular-nums text-secondary/75">
              {formatBytes(storage.availableBytes)} free
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="px-5 pb-12"
      >
        {downloads.length === 0 ? (
          <View className="items-center gap-2 py-20">
            <Download
              size={22}
              strokeWidth={1.6}
              color="rgba(255, 255, 255, 0.35)"
            />
            <Text className="text-xs font-medium text-secondary/70">
              No downloads
            </Text>
          </View>
        ) : (
          <View
            style={{
              borderTopColor: "rgba(255, 255, 255, 0.08)",
              borderTopWidth: 0.5,
            }}
          >
            {downloads.map((item) => {
              const pct = Math.round(item.progress * 100);
              const etaLabel =
                item.status === "downloading"
                  ? formatEta(item.etaSeconds)
                  : null;
              const isError = item.status === "error";
              const meta =
                item.status === "completed"
                  ? formatBytes(item.totalBytes || item.bytesWritten)
                  : item.status === "error"
                    ? (item.errorMessage ?? "Failed")
                    : item.status === "paused"
                      ? `Paused · ${pct}%`
                      : item.totalBytes > 0
                        ? `${formatBytes(item.bytesWritten)} / ${formatBytes(item.totalBytes)} · ${pct}%${etaLabel ? ` · ${etaLabel}` : ""}`
                        : "Starting...";

              return (
                <View
                  key={item.id}
                  style={{
                    borderBottomColor: "rgba(255, 255, 255, 0.06)",
                    borderBottomWidth: 0.5,
                  }}
                  className="gap-2.5 py-3.5"
                >
                  <View className="flex-row items-center gap-3">
                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text
                        className="text-[15px] font-medium text-primary"
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text
                        className={`text-[12px] tabular-nums ${
                          isError ? "text-[#F87171]" : "text-secondary/75"
                        }`}
                        numberOfLines={1}
                      >
                        {meta}
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-1">
                      {item.status === "completed" ? (
                        <View className="h-9 w-9 items-center justify-center">
                          <Check size={16} color={THEME.success} />
                        </View>
                      ) : item.status === "downloading" ? (
                        <Pressable
                          onPress={() => {
                            void pauseDownload(item.id);
                          }}
                          hitSlop={6}
                          accessibilityLabel="Pause download"
                          className="h-9 w-9 items-center justify-center active:opacity-60"
                        >
                          <Pause size={16} color={THEME.primary} />
                        </Pressable>
                      ) : item.status === "paused" ? (
                        <Pressable
                          onPress={() => {
                            void resumeDownload(item.id);
                          }}
                          hitSlop={6}
                          accessibilityLabel="Resume download"
                          className="h-9 w-9 items-center justify-center active:opacity-60"
                        >
                          <Play size={16} color={THEME.primary} />
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => {
                            void resumeDownload(item.id);
                          }}
                          hitSlop={6}
                          accessibilityLabel="Retry download"
                          className="h-9 w-9 items-center justify-center active:opacity-60"
                        >
                          <RotateCw size={16} color="#F87171" />
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => handleDelete(item)}
                        hitSlop={6}
                        accessibilityLabel="Delete download"
                        className="h-9 w-9 items-center justify-center active:opacity-60"
                      >
                        <Trash2
                          size={15}
                          color="rgba(255, 255, 255, 0.45)"
                        />
                      </Pressable>
                    </View>
                  </View>

                  {item.status !== "completed" ? (
                    <View className="h-[2px] overflow-hidden rounded-full bg-white/[0.08]">
                      <View
                        className={`h-full rounded-full ${
                          isError ? "bg-[#F87171]" : "bg-primary"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
