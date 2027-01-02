import { Skeleton } from "@/components/ui/Skeleton";
import { useCatalogTitleDetails } from "@/hooks/useCatalog";
import { useDownloads } from "@/hooks/useDownloads";
import { THEME } from "@/lib/theme";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import {
  Check,
  ChevronLeft,
  Download,
  Film,
  Pause,
  RotateCw,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

export default function CatalogDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, error } = useCatalogTitleDetails(id);
  const { downloads, startDownload, pauseDownload, resumeDownload } =
    useDownloads();

  const title = data?.title ?? null;
  const episodes = data?.episodes;

  const seasons = useMemo(() => {
    const list = episodes ?? [];
    return Array.from(new Set(list.map((e) => e.season_number))).sort(
      (a, b) => a - b
    );
  }, [episodes]);

  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);
  const activeSeason =
    selectedSeason !== null && seasons.includes(selectedSeason)
      ? selectedSeason
      : (seasons[0] ?? 1);

  const visibleEpisodes = useMemo(
    () => (episodes ?? []).filter((e) => e.season_number === activeSeason),
    [episodes, activeSeason]
  );

  const bannerUri = useMemo(() => {
    const firstStill = (episodes ?? []).find((e) => Boolean(e.still_url))
      ?.still_url;
    return title?.poster_url ?? firstStill ?? null;
  }, [episodes, title]);

  const downloadByUrl = useMemo(() => {
    const map = new Map<string, (typeof downloads)[number]>();
    for (const dl of downloads) {
      map.set(dl.sourceUrl, dl);
    }
    return map;
  }, [downloads]);

  const renderDownloadButton = (
    label: string,
    driveUrl: string,
    fullWidth = false
  ) => {
    const dl = downloadByUrl.get(driveUrl);
    const isDownloaded = dl?.status === "completed";
    const isDownloading = dl?.status === "downloading";
    const isPaused = dl?.status === "paused";
    const isError = dl?.status === "error";
    const pct = dl ? Math.round(dl.progress * 100) : 0;

    return (
      <Pressable
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          if (isDownloading && dl) {
            void pauseDownload(dl.id);
          } else if ((isPaused || isError) && dl) {
            void resumeDownload(dl.id);
          } else if (!isDownloaded) {
            void startDownload({ title: label, driveUrl });
          }
        }}
        disabled={isDownloaded}
        style={{
          backgroundColor: isDownloaded
            ? "rgba(52, 211, 153, 0.14)"
            : isError
              ? "rgba(248, 113, 113, 0.14)"
              : fullWidth
                ? THEME.primary
                : "rgba(255, 255, 255, 0.08)",
          borderColor: isDownloaded
            ? "rgba(52, 211, 153, 0.3)"
            : isError
              ? "rgba(248, 113, 113, 0.3)"
              : fullWidth
                ? THEME.primary
                : "rgba(255, 255, 255, 0.12)",
          borderWidth: 0.5,
          minWidth: fullWidth ? undefined : 92,
        }}
        className={`relative flex-row items-center justify-center gap-1.5 overflow-hidden px-3.5 active:opacity-80 ${
          fullWidth ? "h-12 w-full rounded-2xl" : "h-8 rounded-full"
        }`}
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
              backgroundColor: fullWidth
                ? "rgba(0, 0, 0, 0.18)"
                : isDownloading
                  ? "rgba(255, 255, 255, 0.22)"
                  : "rgba(255, 255, 255, 0.1)",
            }}
          />
        ) : null}
        {isDownloading ? (
          <Pause
            size={fullWidth ? 16 : 12}
            color={fullWidth ? "#090909" : THEME.primary}
          />
        ) : isPaused || isError ? (
          <RotateCw
            size={fullWidth ? 16 : 12}
            color={isError ? "#F87171" : fullWidth ? "#090909" : THEME.primary}
          />
        ) : isDownloaded ? (
          <Check size={fullWidth ? 16 : 12} color={THEME.success} />
        ) : (
          <Download
            size={fullWidth ? 16 : 12}
            color={fullWidth ? "#090909" : THEME.primary}
          />
        )}
        <Text
          className={`font-semibold tabular-nums ${
            fullWidth ? "text-sm" : "text-[11px]"
          } ${
            isDownloaded
              ? "text-[#34D399]"
              : isError
                ? "text-[#F87171]"
                : fullWidth
                  ? "text-[#090909]"
                  : "text-primary"
          }`}
        >
          {isDownloaded
            ? "Downloaded"
            : isDownloading
              ? fullWidth
                ? `Downloading · ${pct}%`
                : `${pct}%`
              : isPaused
                ? fullWidth
                  ? `Resume · ${pct}%`
                  : `${pct}%`
                : isError
                  ? "Retry"
                  : "Download"}
        </Text>
      </Pressable>
    );
  };

  if (isLoading) {
    return (
      <View className="flex-1 bg-bg">
        <Skeleton className="h-[340px] w-full rounded-none" />
        <View className="gap-3 px-5 pt-4">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-32" />
          <View className="mt-2 flex-row gap-2">
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
          </View>
          <Skeleton className="mt-2 h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </View>
      </View>
    );
  }

  if (error || !title) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-bg px-6">
        <Text className="text-base font-semibold text-primary">
          Title unavailable
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="rounded-xl bg-accent px-5 py-2.5 active:opacity-80"
        >
          <Text className="text-sm font-semibold text-[#090909]">Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const metaParts = [
    title.type === "series" ? "Series" : "Movie",
    title.year ? String(title.year) : null,
    title.type === "series" && seasons.length > 0
      ? `${seasons.length} ${seasons.length === 1 ? "season" : "seasons"}`
      : null,
  ].filter(Boolean);

  return (
    <View className="flex-1 bg-bg">
      {/* Fixed Full-bleed Hero */}
      <View style={{ height: 410 }} className="relative w-full shrink-0 bg-surface">
        {bannerUri ? (
          <Image
            source={{ uri: bannerUri }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            transition={220}
          />
        ) : (
          <View className="flex-1 items-center justify-center bg-[#121214]">
            <Film size={40} color={THEME.secondary} strokeWidth={1.25} />
          </View>
        )}

        <Svg
          pointerEvents="none"
          width="100%"
          height="110"
          style={{ position: "absolute", top: 0, left: 0, right: 0 }}
        >
          <Defs>
            <LinearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#090909" stopOpacity="0.6" />
              <Stop offset="1" stopColor="#090909" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="110" fill="url(#topFade)" />
        </Svg>

        <Svg
          pointerEvents="none"
          width="100%"
          height="240"
          style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}
        >
          <Defs>
            <LinearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#090909" stopOpacity="0" />
              <Stop offset="0.6" stopColor="#090909" stopOpacity="0.82" />
              <Stop offset="1" stopColor="#090909" stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="240" fill="url(#bottomFade)" />
        </Svg>

        <View className="absolute bottom-0 left-0 right-0 gap-1.5 px-5 pb-3">
          <Text className="text-[26px] font-bold leading-[30px] tracking-tight text-white">
            {title.title}
          </Text>
          <Text className="text-[12px] text-white/60">
            {metaParts.join(" · ")}
          </Text>
          {title.overview ? (
            <Text
              className="mt-1 text-[13px] leading-[19px] text-white/68"
              numberOfLines={3}
            >
              {title.overview}
            </Text>
          ) : null}
        </View>
      </View>

      {title.type === "movie" && title.drive_url ? (
        <View className="px-5 pt-3">
          {renderDownloadButton(title.title, title.drive_url, true)}
        </View>
      ) : (
        <View className="flex-1 px-5 pt-2">
          {seasons.length > 0 ? (
            <View
              style={{
                borderBottomColor: "rgba(255, 255, 255, 0.08)",
                borderBottomWidth: 0.5,
              }}
              className="shrink-0"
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
                      onPress={() => {
                        if (!active) {
                          void Haptics.selectionAsync().catch(() => {});
                        }
                        setSelectedSeason(season);
                      }}
                      className="pb-2.5 pt-1 active:opacity-75"
                    >
                      <Text
                        className={`text-[13px] font-semibold ${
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
            className="flex-1"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 28) }}
          >
            {visibleEpisodes.length === 0 ? (
              <Text className="py-10 text-center text-xs text-secondary">
                No episodes available
              </Text>
            ) : (
              visibleEpisodes.map((ep, index) => {
                const epLabel = `${title.title} S${String(
                  ep.season_number
                ).padStart(2, "0")}E${String(ep.episode_number).padStart(
                  2,
                  "0"
                )} · ${ep.episode_title}`.slice(0, 120);
                const dl = downloadByUrl.get(ep.drive_url);
                const isDownloaded = dl?.status === "completed";
                const isDownloading = dl?.status === "downloading";
                const isPaused = dl?.status === "paused";
                const isError = dl?.status === "error";
                const pct = dl ? Math.round(dl.progress * 100) : 0;

                return (
                  <View
                    key={ep.id}
                    style={
                      index > 0
                        ? {
                            borderTopColor: "rgba(255, 255, 255, 0.06)",
                            borderTopWidth: 0.5,
                          }
                        : undefined
                    }
                    className="flex-row items-center gap-3 py-3"
                  >
                    <View
                      style={{ width: 120, aspectRatio: 16 / 9 }}
                      className="relative shrink-0 overflow-hidden rounded-lg bg-surface"
                    >
                      {ep.still_url ? (
                        <Image
                          source={{ uri: ep.still_url }}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
                          transition={160}
                        />
                      ) : (
                        <View className="flex-1 items-center justify-center">
                          <Film size={16} color={THEME.secondary} />
                        </View>
                      )}
                      {ep.runtime_min ? (
                        <View
                          style={{
                            backgroundColor: "rgba(0, 0, 0, 0.7)",
                          }}
                          className="absolute bottom-1 right-1 rounded px-1 py-0.5"
                        >
                          <Text className="text-[10px] font-medium tabular-nums text-white/90">
                            {ep.runtime_min}m
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text
                        className="text-[11px] tabular-nums text-secondary/65"
                        numberOfLines={1}
                      >
                        Ep {ep.episode_number}
                      </Text>
                      <Text
                        className="text-[14px] font-medium leading-[18px] text-primary"
                        numberOfLines={2}
                      >
                        {ep.episode_title}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => {
                        void Haptics.impactAsync(
                          Haptics.ImpactFeedbackStyle.Light
                        ).catch(() => {});
                        if (isDownloading && dl) {
                          void pauseDownload(dl.id);
                        } else if ((isPaused || isError) && dl) {
                          void resumeDownload(dl.id);
                        } else if (!isDownloaded) {
                          void startDownload({
                            title: epLabel,
                            driveUrl: ep.drive_url,
                          });
                        }
                      }}
                      disabled={isDownloaded}
                      hitSlop={8}
                      accessibilityLabel={
                        isDownloaded
                          ? "Downloaded"
                          : isDownloading
                            ? `Downloading ${pct}%`
                            : isPaused
                              ? `Resume ${pct}%`
                              : isError
                                ? "Retry download"
                                : "Download episode"
                      }
                      className="h-9 w-9 shrink-0 items-center justify-center active:opacity-60"
                    >
                      {isDownloading ? (
                        <Text className="text-[11px] font-semibold tabular-nums text-primary">
                          {pct}%
                        </Text>
                      ) : isPaused || isError ? (
                        <RotateCw
                          size={16}
                          color={isError ? "#F87171" : THEME.primary}
                        />
                      ) : isDownloaded ? (
                        <Check size={17} color={THEME.success} />
                      ) : (
                        <Download
                          size={17}
                          strokeWidth={1.8}
                          color="rgba(255, 255, 255, 0.72)"
                        />
                      )}
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      )}

      <Pressable
        onPress={() => router.back()}
        accessibilityLabel="Back"
        hitSlop={10}
        style={{
          top: insets.top + 8,
          left: 12,
        }}
        className="absolute h-9 w-9 items-center justify-center active:opacity-60"
      >
        <ChevronLeft size={24} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}
