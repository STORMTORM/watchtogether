import { formatTimestamp } from "@/lib/format";
import { THEME } from "@/lib/theme";
import {
  formatEta,
  type LocalDownloadItem,
} from "@/services/downloadService";
import type {
  PlaybackCommandPayload,
  PlaybackStatus,
  Room,
  RoomMediaItem,
} from "@/types/room";
import { useEvent, useEventListener } from "expo";
import * as ScreenOrientation from "expo-screen-orientation";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  ChevronsLeft,
  ChevronsRight,
  Download,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
} from "lucide-react-native";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  type LayoutChangeEvent,
  Modal,
  Pressable,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export interface RoomVideoPlayerHandle {
  applyRemoteCommand: (payload: PlaybackCommandPayload) => void;
  resetForNewMedia: () => void;
}

interface RoomVideoPlayerProps {
  room: Room;
  activeMedia: RoomMediaItem | null;
  activeDownload?: LocalDownloadItem;
  isHost: boolean;
  onDispatchCommand: (
    type: PlaybackCommandPayload["type"],
    nextStatus: PlaybackStatus,
    nextPosition: number
  ) => Promise<void>;
  onDownloadMedia: (item: RoomMediaItem) => Promise<void>;
  onRefreshRoom: () => Promise<unknown>;
}

function getLiveRoomPosition(room: Room): number {
  if (room.playback_status !== "playing") {
    return room.playback_position;
  }
  const updatedMs = new Date(room.playback_updated_at).getTime();
  if (Number.isNaN(updatedMs)) return room.playback_position;
  const elapsed = Math.max(0, (Date.now() - updatedMs) / 1000);
  return room.playback_position + elapsed;
}

export const RoomVideoPlayer = forwardRef<
  RoomVideoPlayerHandle,
  RoomVideoPlayerProps
>(function RoomVideoPlayer(
  {
    room,
    activeMedia,
    activeDownload,
    isHost,
    onDispatchCommand,
    onDownloadMedia,
    onRefreshRoom,
  },
  ref
) {
  const insets = useSafeAreaInsets();
  const hasSeededRef = useRef(false);
  const startedDownloadRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomRef = useRef(room);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsTick, setControlsTick] = useState(0);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [scrubPosition, setScrubPosition] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(1);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const localVideoUri =
    activeDownload?.status === "completed" ? activeDownload.localUri : null;

  useEffect(() => {
    if (activeDownload?.status === "downloading") {
      startedDownloadRef.current = true;
    }
  }, [activeDownload?.status]);

  const player = useVideoPlayer(localVideoUri, (p) => {
    p.timeUpdateEventInterval = 0.5;
    p.loop = false;
    p.staysActiveInBackground = true;
  });

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });
  const { currentTime } = useEvent(player, "timeUpdate", {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });

  const syncInitialPlayback = useCallback(() => {
    const latestRoom = roomRef.current;
    if (!latestRoom || !localVideoUri || hasSeededRef.current) return;
    hasSeededRef.current = true;

    const targetPos = getLiveRoomPosition(latestRoom);
    if (targetPos > 0) {
      player.currentTime = targetPos;
    }

    if (startedDownloadRef.current) {
      startedDownloadRef.current = false;
      player.pause();
    } else if (latestRoom.playback_status === "playing") {
      player.play();
    } else {
      player.pause();
    }
  }, [localVideoUri, player]);

  useEventListener(player, "sourceLoad", ({ duration }) => {
    setLoadedUri(localVideoUri);
    setDurationSeconds(duration > 0 ? duration : 0);
    if (player.status === "readyToPlay") {
      syncInitialPlayback();
    }
  });

  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "readyToPlay") {
      syncInitialPlayback();
    }
  });

  useEffect(() => {
    hasSeededRef.current = false;
  }, [localVideoUri]);

  useEffect(() => {
    if (localVideoUri && player.status === "readyToPlay" && !hasSeededRef.current) {
      syncInitialPlayback();
    }
  }, [localVideoUri, player.status, room.playback_status, syncInitialPlayback]);

  const showToast = useCallback((text: string) => {
    setActionToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      void ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.PORTRAIT_UP
      ).catch(() => {});
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      applyRemoteCommand: (payload: PlaybackCommandPayload) => {
        const actor = payload.senderName ?? "Someone";
        if (payload.type === "seek") {
          showToast(`${actor} seeked to ${formatTimestamp(payload.position)}`);
        } else if (payload.type === "play") {
          showToast(`${actor} resumed`);
        } else if (payload.type === "pause") {
          showToast(`${actor} paused`);
        }

        if (
          payload.type === "seek" ||
          Math.abs((player.currentTime ?? 0) - payload.position) > 1.2
        ) {
          player.seekBy(payload.position - (player.currentTime ?? 0));
        }

        if (payload.playbackStatus === "playing") {
          player.play();
        } else {
          player.pause();
        }
      },
      resetForNewMedia: () => {
        hasSeededRef.current = false;
      },
    }),
    [player, showToast]
  );

  // Auto-hide controls after 3s while playing
  useEffect(() => {
    if (!isPlaying || !showControls || scrubPosition !== null) return;
    const timer = setTimeout(() => setShowControls(false), 3000);
    return () => clearTimeout(timer);
  }, [isPlaying, showControls, controlsTick, scrubPosition]);

  // Resync when returning to foreground
  useEffect(() => {
    if (!localVideoUri) return;

    const sub = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState !== "active") return;
        void onRefreshRoom().then(() => {
          const latestRoom = roomRef.current;
          if (!latestRoom) return;
          const targetPos = getLiveRoomPosition(latestRoom);
          if (Math.abs((player.currentTime ?? 0) - targetPos) > 1.2) {
            player.seekBy(targetPos - (player.currentTime ?? 0));
          }
          if (latestRoom.playback_status === "playing") {
            player.play();
          } else {
            player.pause();
          }
        });
      }
    );

    return () => sub.remove();
  }, [localVideoUri, onRefreshRoom, player]);

  const bumpControls = useCallback(() => {
    setShowControls(true);
    setControlsTick((t) => t + 1);
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => {});
  }, []);

  const toggleFullscreen = useCallback(() => {
    bumpControls();
    if (isFullscreen) {
      exitFullscreen();
    } else {
      setIsFullscreen(true);
      void ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.LANDSCAPE
      ).catch(() => {});
    }
  }, [bumpControls, exitFullscreen, isFullscreen]);

  const displayedPosition = scrubPosition ?? currentTime ?? 0;

  const commitSeek = useCallback(
    (nextPos: number) => {
      if (!localVideoUri) return;
      bumpControls();
      player.seekBy(nextPos - (player.currentTime ?? 0));
      void onDispatchCommand(
        "seek",
        isPlaying ? "playing" : "paused",
        nextPos
      );
    },
    [bumpControls, isPlaying, localVideoUri, onDispatchCommand, player]
  );

  const handleTogglePlay = useCallback(() => {
    if (!localVideoUri) return;
    bumpControls();
    const nextStatus: PlaybackStatus = isPlaying ? "paused" : "playing";
    if (nextStatus === "playing") {
      player.play();
    } else {
      player.pause();
    }
    void onDispatchCommand(
      nextStatus === "playing" ? "play" : "pause",
      nextStatus,
      currentTime ?? 0
    );
  }, [
    bumpControls,
    currentTime,
    isPlaying,
    localVideoUri,
    onDispatchCommand,
    player,
  ]);

  const handleSeekBy = useCallback(
    (delta: number) => {
      if (!localVideoUri) return;
      const maxDur =
        durationSeconds > 0 ? durationSeconds : (currentTime ?? 0) + 60;
      const nextPos = Math.max(
        0,
        Math.min(maxDur, Math.round((currentTime ?? 0) + delta))
      );
      commitSeek(nextPos);
    },
    [commitSeek, currentTime, durationSeconds, localVideoUri]
  );

  const posFromX = useCallback(
    (x: number) => {
      if (durationSeconds <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, x / trackWidth));
      return Math.round(ratio * durationSeconds);
    },
    [durationSeconds, trackWidth]
  );

  const scrubGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .onBegin((e) => {
        bumpControls();
        setScrubPosition(posFromX(e.x));
      })
      .onUpdate((e) => {
        setScrubPosition(posFromX(e.x));
      })
      .onEnd((e) => {
        const target = posFromX(e.x);
        setScrubPosition(null);
        commitSeek(target);
      })
      .onFinalize(() => {
        setScrubPosition(null);
      });

    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((e) => {
        commitSeek(posFromX(e.x));
      });

    return Gesture.Race(pan, tap);
  }, [bumpControls, commitSeek, posFromX]);

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(Math.max(1, e.nativeEvent.layout.width));
  };

  const progressPct =
    durationSeconds > 0
      ? Math.min(100, Math.max(0, (displayedPosition / durationSeconds) * 100))
      : 0;
  const isVideoLoading = Boolean(localVideoUri) && loadedUri !== localVideoUri;

  const renderPlayerSurface = (fullscreen: boolean) => (
    <>
      <VideoView
        player={player}
        style={{ width: "100%", height: "100%" }}
        contentFit="contain"
        nativeControls={false}
        allowsPictureInPicture
      />

      <Pressable
        onPress={() => {
          setShowControls((prev) => {
            const next = !prev;
            if (next) setControlsTick((t) => t + 1);
            return next;
          });
        }}
        className="absolute inset-0"
        style={{
          backgroundColor: showControls ? "rgba(0,0,0,0.45)" : "transparent",
        }}
      />

      {actionToast ? (
        <View
          pointerEvents="none"
          className="absolute left-0 right-0 top-3 items-center"
        >
          <View className="rounded-full bg-black/75 px-3 py-1">
            <Text className="text-[11px] font-medium text-primary">
              {actionToast}
            </Text>
          </View>
        </View>
      ) : null}

      {isVideoLoading ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center"
        >
          <ActivityIndicator size="large" color={THEME.accent} />
        </View>
      ) : null}

      {showControls && !isVideoLoading ? (
        <>
          <View
            pointerEvents="box-none"
            className="absolute inset-0 items-center justify-center"
          >
            <View
              pointerEvents="box-none"
              className={`flex-row items-center justify-center ${
                fullscreen ? "gap-11" : "gap-8"
              }`}
            >
              <Pressable
                onPress={() => handleSeekBy(-10)}
                accessibilityLabel="Seek Backward 10s"
                className={`items-center justify-center rounded-full bg-black/60 active:opacity-75 ${
                  fullscreen ? "h-14 w-14" : "h-11 w-11"
                }`}
              >
                <ChevronsLeft
                  size={fullscreen ? 26 : 20}
                  color={THEME.primary}
                />
              </Pressable>

              <Pressable
                onPress={handleTogglePlay}
                accessibilityLabel={isPlaying ? "Pause" : "Play"}
                style={{
                  width: fullscreen ? 68 : 56,
                  height: fullscreen ? 68 : 56,
                  borderRadius: fullscreen ? 34 : 28,
                }}
                className="items-center justify-center bg-accent active:opacity-85"
              >
                {isPlaying ? (
                  <Pause
                    size={fullscreen ? 28 : 24}
                    color="#090909"
                    fill="#090909"
                  />
                ) : (
                  <Play
                    size={fullscreen ? 28 : 24}
                    color="#090909"
                    fill="#090909"
                    style={{ marginLeft: 3 }}
                  />
                )}
              </Pressable>

              <Pressable
                onPress={() => handleSeekBy(10)}
                accessibilityLabel="Seek Forward 10s"
                className={`items-center justify-center rounded-full bg-black/60 active:opacity-75 ${
                  fullscreen ? "h-14 w-14" : "h-11 w-11"
                }`}
              >
                <ChevronsRight
                  size={fullscreen ? 26 : 20}
                  color={THEME.primary}
                />
              </Pressable>
            </View>
          </View>

          <View
            pointerEvents="box-none"
            style={{
              paddingHorizontal: fullscreen
                ? Math.max(insets.left, insets.right, 32)
                : 16,
              paddingBottom: fullscreen ? Math.max(insets.bottom, 18) : 12,
            }}
            className="absolute bottom-0 left-0 right-0 gap-1.5"
          >
            <View className="flex-row items-center justify-between">
              <Text
                className={`font-mono text-primary ${
                  fullscreen ? "text-xs" : "text-[11px]"
                }`}
              >
                {formatTimestamp(displayedPosition)}{" "}
                <Text className="text-secondary">
                  / {formatTimestamp(durationSeconds)}
                </Text>
              </Text>
              <Pressable
                onPress={toggleFullscreen}
                accessibilityLabel={
                  fullscreen ? "Exit Fullscreen" : "Fullscreen"
                }
                className={`items-center justify-center rounded-lg bg-black/55 active:opacity-75 ${
                  fullscreen ? "h-9 w-9" : "h-8 w-8"
                }`}
              >
                {fullscreen ? (
                  <Minimize2 size={17} color={THEME.primary} />
                ) : (
                  <Maximize2 size={15} color={THEME.primary} />
                )}
              </Pressable>
            </View>

            <GestureDetector gesture={scrubGesture}>
              <View onLayout={handleTrackLayout} className="justify-center py-2">
                <View className="h-1 overflow-visible rounded-full bg-white/25">
                  <View
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${progressPct}%` }}
                  />
                  <View
                    className="absolute -top-1 h-3 w-3 -translate-x-1.5 rounded-full bg-accent"
                    style={{ left: `${progressPct}%` }}
                  />
                </View>
              </View>
            </GestureDetector>
          </View>
        </>
      ) : null}
    </>
  );

  return (
    <>
      <View
        style={{ width: "100%", aspectRatio: 16 / 9 }}
        className="relative overflow-hidden bg-black"
      >
        {localVideoUri && !isFullscreen ? (
          renderPlayerSurface(false)
        ) : localVideoUri && isFullscreen ? (
          <View className="flex-1 bg-black" />
        ) : activeMedia ? (
          <View className="flex-1 items-center justify-center gap-3 bg-[#0E0E10] px-6">
            <Text
              className="text-center text-sm font-semibold text-primary"
              numberOfLines={1}
            >
              {activeMedia.title}
            </Text>
            {activeDownload?.status === "downloading" ? (
              <View className="w-48 items-center gap-2">
                <View className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                  <View
                    className="h-full rounded-full bg-accent"
                    style={{
                      width: `${Math.round(activeDownload.progress * 100)}%`,
                    }}
                  />
                </View>
                <View className="items-center gap-0.5">
                  <Text className="text-xs text-secondary">
                    Downloading ({Math.round(activeDownload.progress * 100)}%)
                  </Text>
                  {formatEta(activeDownload.etaSeconds) ? (
                    <Text className="text-[11px] text-secondary/80">
                      {formatEta(activeDownload.etaSeconds)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  void onDownloadMedia(activeMedia);
                }}
                className="flex-row items-center gap-2 rounded-xl bg-accent px-4 py-2.5 active:opacity-80"
              >
                <Download size={15} color="#090909" />
                <Text className="text-xs font-semibold text-[#090909]">
                  Download to Watch
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View className="flex-1 items-center justify-center gap-1.5 bg-[#0E0E10] px-6">
            <Film size={22} color={THEME.secondary} />
            <Text className="text-xs font-medium text-secondary">
              {isHost
                ? "Select a video in Media to start"
                : "Waiting for host to select a video"}
            </Text>
          </View>
        )}
      </View>

      <Modal
        visible={isFullscreen && Boolean(localVideoUri)}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        supportedOrientations={[
          "landscape",
          "landscape-left",
          "landscape-right",
          "portrait",
        ]}
        onRequestClose={exitFullscreen}
      >
        <View className="relative flex-1 bg-black">
          {localVideoUri && isFullscreen ? renderPlayerSurface(true) : null}
        </View>
      </Modal>
    </>
  );
});
