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
  RoomChatMessage,
  RoomMediaItem,
} from "@/types/room";
import { StatusBar } from "expo-status-bar";
import { useEvent, useEventListener } from "expo";
import * as Haptics from "expo-haptics";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as ScreenOrientation from "expo-screen-orientation";
import { type SubtitleTrack, useVideoPlayer, VideoView } from "expo-video";
import {
  Captions,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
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
  Keyboard,
  type LayoutChangeEvent,
  Modal,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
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
  realtimeStatus: string;
  latestChatMessage?: RoomChatMessage | null;
  currentGuestId?: string;
  onDispatchCommand: (
    type: PlaybackCommandPayload["type"],
    nextStatus: PlaybackStatus,
    nextPosition: number
  ) => Promise<void>;
  onDownloadMedia: (item: RoomMediaItem) => Promise<void>;
  onPauseDownload?: (downloadId: string) => void;
  onResumeDownload?: (downloadId: string) => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
  onRefreshRoom: () => Promise<{ data?: { room?: Room } } | unknown>;
}

const EPISODE_TITLE_RE = /^.+?\s+S\d{2}E\d{2}\s*·\s*(.+)$/;

function getDisplayMediaTitle(rawTitle: string): string {
  const match = rawTitle.match(EPISODE_TITLE_RE);
  return match ? match[1].trim() : rawTitle;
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
    realtimeStatus,
    latestChatMessage,
    currentGuestId,
    onDispatchCommand,
    onDownloadMedia,
    onPauseDownload,
    onResumeDownload,
    onFullscreenChange,
    onRefreshRoom,
  },
  ref
) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const portraitPlayerWidth = Math.min(windowWidth, windowHeight);
  const portraitPlayerHeight = Math.round((portraitPlayerWidth * 9) / 16);
  const isMountedRef = useRef(true);
  const hasSeededRef = useRef(false);
  const startedDownloadRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const catchUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hostPlaySyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const seekIndicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const chatPopupTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const lastSeenChatIdRef = useRef<string | null>(
    latestChatMessage?.id ?? null
  );
  const hasSubscribedOnceRef = useRef(realtimeStatus === "SUBSCRIBED");
  const prevRealtimeStatusRef = useRef(realtimeStatus);
  const lastLocalActionAtRef = useRef(0);
  const lastRemoteCommandRef = useRef<{
    position: number;
    playbackStatus: PlaybackStatus;
    receivedAtMs: number;
  } | null>(null);
  const roomRef = useRef(room);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsTick, setControlsTick] = useState(0);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [errorForUri, setErrorForUri] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [scrubPosition, setScrubPosition] = useState<number | null>(null);
  const scrubPositionRef = useRef<number | null>(null);
  useEffect(() => {
    scrubPositionRef.current = scrubPosition;
  }, [scrubPosition]);
  const [trackWidth, setTrackWidth] = useState(1);
  const [playerWidth, setPlayerWidth] = useState(320);
  const [actionToast, setActionToast] = useState<{
    type: "play" | "pause" | "seek";
    actor: string;
    detail?: string;
  } | null>(null);
  const toastOpacity = useSharedValue(0);
  const toastTranslateY = useSharedValue(-6);
  const [chatPopups, setChatPopups] = useState<
    { id: string; senderName: string; text: string }[]
  >([]);
  const [seekIndicator, setSeekIndicator] = useState<{
    side: "left" | "right";
    seconds: number;
  } | null>(null);
  const seekIndicatorOpacity = useSharedValue(0);
  const dragY = useSharedValue(0);
  const controlsOpacity = useSharedValue(1);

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
    p.preservesPitch = true;
  });

  const resetPlaybackRate = useCallback(() => {
    if (catchUpTimerRef.current) {
      clearTimeout(catchUpTimerRef.current);
      catchUpTimerRef.current = null;
    }
    if (player.playbackRate !== 1) {
      player.playbackRate = 1;
    }
  }, [player]);

  const applySmoothDriftCorrection = useCallback(
    (targetPosition: number, hardSeekThreshold: number) => {
      const current = player.currentTime ?? 0;
      const diff = targetPosition - current; // positive = we are behind
      const absDiff = Math.abs(diff);

      if (absDiff < 0.5) {
        resetPlaybackRate();
        return;
      }

      if (absDiff > hardSeekThreshold) {
        resetPlaybackRate();
        player.currentTime = targetPosition;
        return;
      }

      // Gently nudge speed (1.06x / 0.94x) to catch up without a visible jump
      const nudge = diff > 0 ? 0.06 : -0.06;
      player.preservesPitch = true;
      player.playbackRate = 1 + nudge;

      if (catchUpTimerRef.current) {
        clearTimeout(catchUpTimerRef.current);
      }
      const durationMs = Math.min(
        10000,
        Math.max(800, Math.round((absDiff / Math.abs(nudge)) * 1000))
      );
      catchUpTimerRef.current = setTimeout(() => {
        catchUpTimerRef.current = null;
        player.playbackRate = 1;
      }, durationMs);
    },
    [player, resetPlaybackRate]
  );

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });
  const { currentTime } = useEvent(player, "timeUpdate", {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const [availableSubtitleTracks, setAvailableSubtitleTracks] = useState<
    SubtitleTrack[]
  >([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] =
    useState<SubtitleTrack | null>(null);

  const syncInitialPlayback = useCallback(() => {
    const latestRoom = roomRef.current;
    if (!latestRoom || !localVideoUri || hasSeededRef.current) return;
    hasSeededRef.current = true;

    const remote = lastRemoteCommandRef.current;
    let targetPos = getLiveRoomPosition(latestRoom);
    let targetStatus: PlaybackStatus = latestRoom.playback_status;

    if (remote && Date.now() - remote.receivedAtMs < 60000) {
      const elapsed =
        remote.playbackStatus === "playing"
          ? Math.max(0, (Date.now() - remote.receivedAtMs) / 1000)
          : 0;
      targetPos = Math.max(0, remote.position + elapsed);
      targetStatus = remote.playbackStatus;
    }

    if (targetPos > 0) {
      player.currentTime = targetPos;
    }

    if (targetStatus === "playing") {
      player.play();
    } else {
      player.pause();
    }

    // If a download just completed, reconcile against the freshest DB snapshot
    // in case we missed commands before subscribing or joining.
    if (startedDownloadRef.current) {
      startedDownloadRef.current = false;
      void onRefreshRoom().then((result) => {
        if (!isMountedRef.current) return;
        const freshRoom = (
          result as { data?: { room?: Room } } | undefined
        )?.data?.room;
        if (!freshRoom || player.status !== "readyToPlay") return;
        const latestRemote = lastRemoteCommandRef.current;
        if (latestRemote && Date.now() - latestRemote.receivedAtMs < 15000) {
          return;
        }
        const freshPos = Math.max(0, getLiveRoomPosition(freshRoom));
        if (Math.abs((player.currentTime ?? 0) - freshPos) > 2.0) {
          player.currentTime = freshPos;
        }
        if (freshRoom.playback_status === "playing") {
          player.play();
        } else {
          player.pause();
        }
      });
    }
  }, [localVideoUri, onRefreshRoom, player]);

  useEventListener(player, "sourceLoad", ({ duration }) => {
    setErrorForUri(null);
    setLoadedUri(localVideoUri);
    setDurationSeconds(duration > 0 ? duration : 0);
    setAvailableSubtitleTracks(player.availableSubtitleTracks ?? []);
    setActiveSubtitleTrack(player.subtitleTrack ?? null);
    if (player.status === "readyToPlay") {
      syncInitialPlayback();
    }
  });

  useEventListener(
    player,
    "availableSubtitleTracksChange",
    ({ availableSubtitleTracks: tracks }) => {
      setAvailableSubtitleTracks(tracks);
    }
  );

  useEventListener(
    player,
    "subtitleTrackChange",
    ({ subtitleTrack: track }) => {
      setActiveSubtitleTrack(track);
    }
  );

  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "readyToPlay") {
      setErrorForUri(null);
      syncInitialPlayback();
    } else if (status === "error" && localVideoUri) {
      setErrorForUri(localVideoUri);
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

  const showToast = useCallback(
    (toast: { type: "play" | "pause" | "seek"; actor: string; detail?: string }) => {
      setActionToast(toast);
      toastOpacity.value = withTiming(1, { duration: 160 });
      toastTranslateY.value = withTiming(0, { duration: 180 });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        toastOpacity.value = withTiming(0, { duration: 200 });
        toastTranslateY.value = withTiming(-4, { duration: 200 });
        toastTimerRef.current = setTimeout(() => setActionToast(null), 210);
      }, 1350);
    },
    [toastOpacity, toastTranslateY]
  );

  const animatedToastStyle = useAnimatedStyle(() => ({
    opacity: toastOpacity.value,
    transform: [{ translateY: toastTranslateY.value }],
  }));

  useEffect(() => {
    const timers = chatPopupTimersRef.current;
    if (!isFullscreen) {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      setChatPopups([]);
      if (latestChatMessage) {
        lastSeenChatIdRef.current = latestChatMessage.id;
      }
      return;
    }
    if (!latestChatMessage || latestChatMessage.id === lastSeenChatIdRef.current) {
      return;
    }
    lastSeenChatIdRef.current = latestChatMessage.id;

    if (
      latestChatMessage.kind !== "chat" ||
      (currentGuestId && latestChatMessage.senderGuestId === currentGuestId)
    ) {
      return;
    }

    const popupId = latestChatMessage.id;
    const entry = {
      id: popupId,
      senderName: latestChatMessage.senderName ?? "Someone",
      text: latestChatMessage.text,
    };

    setChatPopups((prev) => {
      if (prev.some((p) => p.id === popupId)) return prev;
      return [...prev.slice(-2), entry];
    });

    const timer = setTimeout(() => {
      timers.delete(popupId);
      setChatPopups((prev) => prev.filter((p) => p.id !== popupId));
    }, 5000);
    timers.set(popupId, timer);
  }, [currentGuestId, isFullscreen, latestChatMessage]);

  useEffect(() => {
    isMountedRef.current = true;
    const timers = chatPopupTimersRef.current;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (catchUpTimerRef.current) clearTimeout(catchUpTimerRef.current);
      if (hostPlaySyncTimerRef.current) {
        clearTimeout(hostPlaySyncTimerRef.current);
      }
      if (seekIndicatorTimerRef.current) {
        clearTimeout(seekIndicatorTimerRef.current);
      }
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      void deactivateKeepAwake("room-playback").catch(() => {});
      void ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.PORTRAIT_UP
      ).catch(() => {});
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      applyRemoteCommand: (payload: PlaybackCommandPayload) => {
        const sentMs = payload.sentAt ? Date.parse(payload.sentAt) : NaN;

        // Always remember the latest remote playback state even while downloading
        // or before the player reaches readyToPlay, so we seek to the live spot once ready.
        lastRemoteCommandRef.current = {
          position: Math.max(0, payload.position),
          playbackStatus: payload.playbackStatus,
          receivedAtMs: Date.now(),
        };

        if (scrubPositionRef.current !== null) {
          return;
        }

        if (payload.type === "sync_state") {
          if (
            !localVideoUri ||
            player.status !== "readyToPlay" ||
            scrubPositionRef.current !== null
          ) {
            return;
          }
          const lastLocalAt = lastLocalActionAtRef.current;
          if (
            Date.now() - lastLocalAt < 2500 ||
            (!Number.isNaN(sentMs) && sentMs < lastLocalAt)
          ) {
            return;
          }
        }

        const actor = payload.senderName ?? "Someone";
        if (payload.type === "seek") {
          showToast({
            type: "seek",
            actor,
            detail: formatTimestamp(payload.position),
          });
        } else if (payload.type === "play") {
          showToast({ type: "play", actor });
        } else if (payload.type === "pause") {
          showToast({ type: "pause", actor });
        }

        // Use a tiny fixed latency estimate instead of raw cross-phone Date.now() - sentMs
        // so clock skew between two devices never causes repeated jumps.
        const transitSeconds = payload.playbackStatus === "playing" ? 0.12 : 0;
        const targetPosition = Math.max(0, payload.position + transitSeconds);
        const isFromHost = Boolean(
          roomRef.current?.host_guest_id &&
            payload.senderGuestId === roomRef.current.host_guest_id
        );

        if (payload.type === "seek") {
          resetPlaybackRate();
          player.currentTime = targetPosition;
        } else if (payload.type === "sync_state") {
          if (payload.playbackStatus === "playing") {
            applySmoothDriftCorrection(targetPosition, 3.5);
          } else {
            resetPlaybackRate();
            if (
              isFromHost &&
              Math.abs((player.currentTime ?? 0) - targetPosition) > 3.5
            ) {
              player.currentTime = targetPosition;
            }
          }
        } else if (payload.type === "pause") {
          // Pause in place when a non-host pauses so a lagging viewer never pulls others back.
          resetPlaybackRate();
          if (
            isFromHost &&
            Math.abs((player.currentTime ?? 0) - targetPosition) > 1.5
          ) {
            player.currentTime = targetPosition;
          }
        } else {
          // On Play: always lock everyone to the host's exact timestamp.
          resetPlaybackRate();
          if (isFromHost) {
            if (Math.abs((player.currentTime ?? 0) - targetPosition) > 0.6) {
              player.currentTime = targetPosition;
            }
          } else if (isHost) {
            // A guest pressed Play while potentially drifted: start playing and
            // immediately broadcast the host's authoritative timestamp so everyone converges.
            if (hostPlaySyncTimerRef.current) {
              clearTimeout(hostPlaySyncTimerRef.current);
            }
            hostPlaySyncTimerRef.current = setTimeout(() => {
              hostPlaySyncTimerRef.current = null;
              if (!isMountedRef.current) return;
              void onDispatchCommand(
                "sync_state",
                "playing",
                player.currentTime ?? 0
              );
            }, 150);
          } else if (Math.abs((player.currentTime ?? 0) - targetPosition) > 2.5) {
            player.currentTime = targetPosition;
          }
        }

        if (payload.playbackStatus === "playing") {
          player.play();
        } else {
          resetPlaybackRate();
          player.pause();
        }
      },
      resetForNewMedia: () => {
        resetPlaybackRate();
        lastRemoteCommandRef.current = null;
        hasSeededRef.current = false;
        setLoadedUri(null);
        setErrorForUri(null);
        setDurationSeconds(0);
      },
    }),
    [
      applySmoothDriftCorrection,
      isHost,
      localVideoUri,
      onDispatchCommand,
      player,
      resetPlaybackRate,
      showToast,
    ]
  );

  // Auto-hide controls after 3s while playing
  useEffect(() => {
    if (!isPlaying || !showControls || scrubPosition !== null) return;
    const timer = setTimeout(() => setShowControls(false), 3000);
    return () => clearTimeout(timer);
  }, [isPlaying, showControls, controlsTick, scrubPosition]);

  // Keep screen awake while video is playing
  useEffect(() => {
    if (!isPlaying || !localVideoUri) {
      void deactivateKeepAwake("room-playback").catch(() => {});
      return;
    }
    void activateKeepAwakeAsync("room-playback").catch(() => {});
    return () => {
      void deactivateKeepAwake("room-playback").catch(() => {});
    };
  }, [isPlaying, localVideoUri]);

  // Host periodic drift heartbeat over Realtime Broadcast (zero DB writes)
  useEffect(() => {
    if (
      !isHost ||
      !isPlaying ||
      !localVideoUri ||
      realtimeStatus !== "SUBSCRIBED"
    ) {
      return;
    }
    const timer = setInterval(() => {
      void onDispatchCommand("sync_state", "playing", player.currentTime ?? 0);
    }, 6000);
    return () => clearInterval(timer);
  }, [isHost, isPlaying, localVideoUri, onDispatchCommand, player, realtimeStatus]);

  const resyncFromRoom = useCallback(() => {
    if (!localVideoUri) return;
    void onRefreshRoom().then((result) => {
      if (!isMountedRef.current) return;
      const freshRoom = (
        result as { data?: { room?: Room } } | undefined
      )?.data?.room;
      const latestRoom = freshRoom ?? roomRef.current;
      if (!latestRoom) return;
      if (player.status !== "readyToPlay") {
        hasSeededRef.current = false;
        return;
      }
      const targetPos = Math.max(0, getLiveRoomPosition(latestRoom));
      if (latestRoom.playback_status === "playing") {
        applySmoothDriftCorrection(targetPos, 3.5);
        player.play();
      } else {
        resetPlaybackRate();
        if (Math.abs((player.currentTime ?? 0) - targetPos) > 2.0) {
          player.currentTime = targetPos;
        }
        player.pause();
      }
    });
  }, [
    applySmoothDriftCorrection,
    localVideoUri,
    onRefreshRoom,
    player,
    resetPlaybackRate,
  ]);

  // Resync when returning to foreground
  useEffect(() => {
    if (!localVideoUri) return;

    const sub = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState === "active") {
          resyncFromRoom();
        }
      }
    );

    return () => sub.remove();
  }, [localVideoUri, resyncFromRoom]);

  // Resync when Realtime reconnects after a drop
  useEffect(() => {
    const prevStatus = prevRealtimeStatusRef.current;
    prevRealtimeStatusRef.current = realtimeStatus;

    if (realtimeStatus === "SUBSCRIBED") {
      if (hasSubscribedOnceRef.current && prevStatus !== "SUBSCRIBED") {
        resyncFromRoom();
      }
      hasSubscribedOnceRef.current = true;
    }
  }, [realtimeStatus, resyncFromRoom]);

  const bumpControls = useCallback(() => {
    setShowControls(true);
    setControlsTick((t) => t + 1);
  }, []);

  const enterFullscreen = useCallback(() => {
    Keyboard.dismiss();
    dragY.value = 0;
    controlsOpacity.value = 0;
    setShowControls(false);
    setIsFullscreen(true);
    onFullscreenChange?.(true);
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.LANDSCAPE
    ).catch(() => {});
  }, [controlsOpacity, dragY, onFullscreenChange]);

  const exitFullscreen = useCallback(() => {
    Keyboard.dismiss();
    dragY.value = 0;
    controlsOpacity.value = 0;
    setShowControls(false);
    setIsFullscreen(false);
    onFullscreenChange?.(false);
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => {});
  }, [controlsOpacity, dragY, onFullscreenChange]);

  const toggleSubtitles = useCallback(() => {
    if (availableSubtitleTracks.length === 0) return;
    void Haptics.selectionAsync().catch(() => {});
    bumpControls();
    if (!activeSubtitleTrack) {
      player.subtitleTrack = availableSubtitleTracks[0];
      return;
    }
    const currentIdx = availableSubtitleTracks.findIndex(
      (t) =>
        (t.id && t.id === activeSubtitleTrack.id) ||
        (t.language === activeSubtitleTrack.language &&
          t.label === activeSubtitleTrack.label)
    );
    const nextIdx = currentIdx + 1;
    player.subtitleTrack =
      nextIdx < availableSubtitleTracks.length
        ? availableSubtitleTracks[nextIdx]
        : null;
  }, [activeSubtitleTrack, availableSubtitleTracks, bumpControls, player]);

  const toggleFullscreen = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  const displayedPosition = scrubPosition ?? currentTime ?? 0;

  const commitSeek = useCallback(
    (nextPos: number) => {
      if (!localVideoUri) return;
      lastLocalActionAtRef.current = Date.now();
      bumpControls();
      player.currentTime = Math.max(0, nextPos);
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
    lastLocalActionAtRef.current = Date.now();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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

  const animatedSeekIndicatorStyle = useAnimatedStyle(() => ({
    opacity: seekIndicatorOpacity.value,
  }));

  const triggerSeekIndicator = useCallback(
    (side: "left" | "right") => {
      setSeekIndicator((prev) => ({
        side,
        seconds: prev && prev.side === side ? prev.seconds + 10 : 10,
      }));
      seekIndicatorOpacity.value = withTiming(1, { duration: 110 });
      if (seekIndicatorTimerRef.current) {
        clearTimeout(seekIndicatorTimerRef.current);
      }
      seekIndicatorTimerRef.current = setTimeout(() => {
        seekIndicatorOpacity.value = withTiming(0, { duration: 200 });
        seekIndicatorTimerRef.current = setTimeout(() => {
          setSeekIndicator(null);
        }, 210);
      }, 500);
    },
    [seekIndicatorOpacity]
  );

  const handleSeekBy = useCallback(
    (delta: number) => {
      if (!localVideoUri) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
        () => {}
      );
      triggerSeekIndicator(delta < 0 ? "left" : "right");
      const maxDur =
        durationSeconds > 0 ? durationSeconds : (currentTime ?? 0) + 60;
      const nextPos = Math.max(
        0,
        Math.min(maxDur, Math.round((currentTime ?? 0) + delta))
      );
      commitSeek(nextPos);
    },
    [commitSeek, currentTime, durationSeconds, localVideoUri, triggerSeekIndicator]
  );

  const surfaceGesture = useMemo(() => {
    const verticalPan = Gesture.Pan()
      .activeOffsetY([-14, 14])
      .failOffsetX([-20, 20])
      .runOnJS(true)
      .onUpdate((e) => {
        if (!localVideoUri) return;
        if (!isFullscreen && e.translationY < 0) {
          dragY.value = Math.max(-180, e.translationY);
        } else if (isFullscreen && e.translationY > 0) {
          dragY.value = Math.min(280, e.translationY);
        }
      })
      .onEnd((e) => {
        if (!localVideoUri) {
          dragY.value = withTiming(0, { duration: 180 });
          return;
        }
        if (!isFullscreen && e.translationY < -70) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          enterFullscreen();
        } else if (isFullscreen && e.translationY > 90) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          exitFullscreen();
        } else {
          dragY.value = withTiming(0, { duration: 180 });
        }
      })
      .onFinalize((_e, success) => {
        if (!success) {
          dragY.value = withTiming(0, { duration: 180 });
        }
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(250)
      .runOnJS(true)
      .onEnd((e) => {
        if (!localVideoUri) return;
        const side = e.x < playerWidth / 2 ? "left" : "right";
        handleSeekBy(side === "left" ? -10 : 10);
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .runOnJS(true)
      .onEnd(() => {
        setShowControls((prev) => {
          const next = !prev;
          if (next) setControlsTick((t) => t + 1);
          return next;
        });
      });

    return Gesture.Race(verticalPan, Gesture.Exclusive(doubleTap, singleTap));
  }, [
    dragY,
    enterFullscreen,
    exitFullscreen,
    handleSeekBy,
    isFullscreen,
    localVideoUri,
    playerWidth,
  ]);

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
        void Haptics.selectionAsync().catch(() => {});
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
        void Haptics.selectionAsync().catch(() => {});
        commitSeek(posFromX(e.x));
      });

    return Gesture.Race(pan, tap);
  }, [bumpControls, commitSeek, posFromX]);

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(Math.max(1, e.nativeEvent.layout.width));
  };

  const handleSurfaceLayout = (e: LayoutChangeEvent) => {
    setPlayerWidth(Math.max(1, e.nativeEvent.layout.width));
  };

  const progressPct =
    durationSeconds > 0
      ? Math.min(100, Math.max(0, (displayedPosition / durationSeconds) * 100))
      : 0;
  const isPlaybackError = Boolean(localVideoUri) && errorForUri === localVideoUri;
  const isVideoLoading =
    Boolean(localVideoUri) && !isPlaybackError && loadedUri !== localVideoUri;
  const controlsVisible = showControls && !isVideoLoading && !isPlaybackError;

  useEffect(() => {
    controlsOpacity.value = withTiming(controlsVisible ? 1 : 0, {
      duration: 200,
    });
  }, [controlsVisible, controlsOpacity]);

  const animatedControlsStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
  }));

  const animatedPortraitStyle = useAnimatedStyle(() => {
    const upProgress = Math.min(1, Math.max(0, -dragY.value / 140));
    return {
      transform: [
        { translateY: dragY.value * 0.22 },
        { scale: 1 + upProgress * 0.1 },
      ],
    };
  });

  const animatedFullscreenBackdropStyle = useAnimatedStyle(() => {
    const pullProgress = Math.min(1, Math.max(0, dragY.value / 240));
    return {
      opacity: 1 - pullProgress * 0.55,
    };
  });

  const animatedFullscreenSurfaceStyle = useAnimatedStyle(() => {
    const pullProgress = Math.min(1, Math.max(0, dragY.value / 240));
    return {
      borderRadius: pullProgress * 18,
      overflow: "hidden" as const,
      transform: [
        { translateY: dragY.value * 0.45 },
        { scale: 1 - pullProgress * 0.2 },
      ],
    };
  });

  const renderPlayerSurface = (fullscreen: boolean) => (
    <>
      <VideoView
        player={player}
        style={{ width: "100%", height: "100%" }}
        contentFit="contain"
        nativeControls={false}
        allowsPictureInPicture
      />

      <GestureDetector gesture={surfaceGesture}>
        <View
          onLayout={handleSurfaceLayout}
          className="absolute inset-0"
        >
          <Animated.View
            pointerEvents="none"
            style={[
              { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
              animatedControlsStyle,
            ]}
          />
        </View>
      </GestureDetector>

      {seekIndicator ? (
        <Animated.View
          pointerEvents="none"
          style={animatedSeekIndicatorStyle}
          className={`absolute bottom-0 top-0 items-center justify-center ${
            seekIndicator.side === "left" ? "left-[16%]" : "right-[16%]"
          }`}
        >
          <View className="items-center gap-1">
            {seekIndicator.side === "left" ? (
              <ChevronsLeft size={22} color="#FFFFFF" />
            ) : (
              <ChevronsRight size={22} color="#FFFFFF" />
            )}
            <Text
              style={{
                textShadowColor: "rgba(0,0,0,0.75)",
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 4,
              }}
              className="text-[11px] font-medium text-white/95"
            >
              {seekIndicator.seconds} seconds
            </Text>
          </View>
        </Animated.View>
      ) : null}

      {actionToast ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { top: fullscreen ? Math.max(insets.top, 14) : 10 },
            animatedToastStyle,
          ]}
          className="absolute left-0 right-0 items-center"
        >
          <View className="flex-row items-center gap-1.5 rounded-full border border-white/10 bg-black/70 px-2.5 py-1">
            {actionToast.type === "play" ? (
              <Play size={10} color={THEME.accent} fill={THEME.accent} />
            ) : actionToast.type === "pause" ? (
              <Pause size={10} color={THEME.primary} fill={THEME.primary} />
            ) : (
              <ChevronsRight size={11} color={THEME.accent} />
            )}
            <Text
              className="max-w-[120px] text-[11px] font-medium text-primary"
              numberOfLines={1}
            >
              {actionToast.actor}
            </Text>
            {actionToast.detail ? (
              <Text className="font-mono text-[11px] text-primary/70">
                · {actionToast.detail}
              </Text>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      {fullscreen && chatPopups.length > 0 ? (
        <View
          pointerEvents="none"
          style={{
            bottom: Math.max(insets.bottom, 16) + 44,
            right: Math.max(insets.right, 20),
            maxWidth: 280,
          }}
          className="absolute items-end gap-1.5"
        >
          {chatPopups.map((popup, index) => {
            const prev = index > 0 ? chatPopups[index - 1] : null;
            const showSender = !prev || prev.senderName !== popup.senderName;
            return (
              <Animated.View
                key={popup.id}
                entering={FadeIn.duration(180)}
                exiting={FadeOut.duration(220)}
                style={{
                  shadowColor: "#000",
                  shadowOpacity: 0.35,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                }}
                className="items-end"
              >
                {showSender ? (
                  <Text
                    style={{
                      color: "rgba(255, 255, 255, 0.95)",
                      textShadowColor: "rgba(0, 0, 0, 0.85)",
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 4,
                    }}
                    className="mb-1 mr-2.5 text-[11px] font-semibold"
                    numberOfLines={1}
                  >
                    {popup.senderName}
                  </Text>
                ) : null}
                <View
                  style={{
                    backgroundColor: "#1A1A1C",
                    borderRadius: 16,
                  }}
                  className="px-3.5 py-2"
                >
                  <Text
                    style={{ color: "#F5F5F5" }}
                    className="text-[14px] leading-[20px]"
                    numberOfLines={2}
                  >
                    {popup.text}
                  </Text>
                </View>
              </Animated.View>
            );
          })}
        </View>
      ) : null}

      {isPlaybackError ? (
        <View className="absolute inset-0 items-center justify-center gap-2 bg-[#0C0C0E] px-6">
          <Film
            size={28}
            strokeWidth={1.5}
            color="rgba(255, 255, 255, 0.4)"
          />
          <Text className="text-center text-xs font-medium text-secondary">
            Can’t play this video format on this device
          </Text>
        </View>
      ) : isVideoLoading ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center"
        >
          <ActivityIndicator size="large" color={THEME.accent} />
        </View>
      ) : null}

      <Animated.View
        pointerEvents={controlsVisible ? "box-none" : "none"}
        style={animatedControlsStyle}
        className="absolute inset-0"
      >
        {activeMedia?.title ? (
          <View
            pointerEvents="none"
            style={{
              top: fullscreen ? Math.max(insets.top, 14) : 10,
              paddingHorizontal: fullscreen
                ? Math.max(insets.left, insets.right, 32)
                : 16,
            }}
            className="absolute left-0 right-0"
          >
            <Text
              style={{
                textShadowColor: "rgba(0,0,0,0.75)",
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 3,
              }}
              className={`font-semibold text-primary ${
                fullscreen ? "text-base" : "text-sm"
              }`}
              numberOfLines={1}
            >
              {getDisplayMediaTitle(activeMedia.title)}
            </Text>
          </View>
        ) : null}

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
                style={{
                  backgroundColor: "rgba(0, 0, 0, 0.35)",
                  borderColor: "rgba(255, 255, 255, 0.14)",
                  borderWidth: 0.5,
                }}
                className={`items-center justify-center rounded-full active:scale-95 active:opacity-75 ${
                  fullscreen ? "h-13 w-13" : "h-11 w-11"
                }`}
              >
                <View className="items-center justify-center">
                  <RotateCcw
                    size={fullscreen ? 26 : 22}
                    strokeWidth={1.75}
                    color={THEME.primary}
                  />
                  <Text
                    className={`absolute font-bold text-primary ${
                      fullscreen ? "pt-0.5 text-[9px]" : "pt-0.5 text-[8px]"
                    }`}
                  >
                    10
                  </Text>
                </View>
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
                style={{
                  backgroundColor: "rgba(0, 0, 0, 0.35)",
                  borderColor: "rgba(255, 255, 255, 0.14)",
                  borderWidth: 0.5,
                }}
                className={`items-center justify-center rounded-full active:scale-95 active:opacity-75 ${
                  fullscreen ? "h-13 w-13" : "h-11 w-11"
                }`}
              >
                <View className="items-center justify-center">
                  <RotateCw
                    size={fullscreen ? 26 : 22}
                    strokeWidth={1.75}
                    color={THEME.primary}
                  />
                  <Text
                    className={`absolute font-bold text-primary ${
                      fullscreen ? "pt-0.5 text-[9px]" : "pt-0.5 text-[8px]"
                    }`}
                  >
                    10
                  </Text>
                </View>
              </Pressable>
            </View>
          </View>

          <View
            pointerEvents="box-none"
            style={{
              paddingHorizontal: fullscreen
                ? Math.max(insets.left, insets.right, 32)
                : 0,
              paddingBottom: fullscreen ? Math.max(insets.bottom, 18) : 0,
            }}
            className="absolute bottom-0 left-0 right-0"
          >
            <View
              className={`flex-row items-center justify-between ${
                fullscreen ? "pb-1.5" : "px-4 pb-1"
              }`}
            >
              <Text
                style={{
                  textShadowColor: "rgba(0,0,0,0.75)",
                  textShadowOffset: { width: 0, height: 1 },
                  textShadowRadius: 3,
                }}
                className={`font-mono font-semibold text-primary ${
                  fullscreen ? "text-sm" : "text-xs"
                }`}
              >
                {formatTimestamp(displayedPosition)}{" "}
                <Text className="font-medium text-primary/70">
                  / {formatTimestamp(durationSeconds)}
                </Text>
              </Text>
              <View className="flex-row items-center gap-2">
                {availableSubtitleTracks.length > 0 ? (
                  <Pressable
                    onPress={toggleSubtitles}
                    accessibilityLabel={
                      activeSubtitleTrack
                        ? `Subtitles on: ${activeSubtitleTrack.label}`
                        : "Turn on subtitles"
                    }
                    style={{
                      backgroundColor: activeSubtitleTrack
                        ? "rgba(255, 255, 255, 0.22)"
                        : "rgba(0, 0, 0, 0.55)",
                    }}
                    className={`items-center justify-center rounded-lg active:opacity-75 ${
                      fullscreen ? "h-9 w-9" : "h-8 w-8"
                    }`}
                  >
                    <Captions
                      size={fullscreen ? 18 : 16}
                      color={
                        activeSubtitleTrack
                          ? "#FFFFFF"
                          : "rgba(255, 255, 255, 0.6)"
                      }
                    />
                  </Pressable>
                ) : null}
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
            </View>

            <GestureDetector gesture={scrubGesture}>
              <View
                onLayout={handleTrackLayout}
                className={`relative justify-end ${fullscreen ? "py-2" : "pt-2"}`}
              >
                {scrubPosition !== null ? (
                  <View
                    pointerEvents="none"
                    style={{
                      left: `${Math.min(92, Math.max(8, progressPct))}%`,
                      transform: [{ translateX: -24 }],
                      bottom: fullscreen ? 22 : 16,
                      backgroundColor: "rgba(0, 0, 0, 0.82)",
                      borderColor: "rgba(255, 255, 255, 0.14)",
                      borderWidth: 0.5,
                    }}
                    className="absolute rounded-md px-2 py-0.5"
                  >
                    <Text className="font-mono text-[11px] font-semibold tabular-nums text-white">
                      {formatTimestamp(scrubPosition)}
                    </Text>
                  </View>
                ) : null}
                <View
                  className={`h-1 overflow-visible bg-white/25 ${
                    fullscreen ? "rounded-full" : ""
                  }`}
                >
                  <View
                    className={`h-full bg-accent ${
                      fullscreen ? "rounded-full" : ""
                    }`}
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
      </Animated.View>
    </>
  );

  return (
    <>
      <StatusBar hidden={isFullscreen && Boolean(localVideoUri)} />
      <View
        style={{
          width: "100%",
          height: portraitPlayerHeight,
        }}
        className="relative z-20 shrink-0 bg-black"
      >
        {localVideoUri && !isFullscreen ? (
          <Animated.View style={[{ flex: 1 }, animatedPortraitStyle]}>
            {renderPlayerSurface(false)}
          </Animated.View>
        ) : localVideoUri && isFullscreen ? (
          <View className="flex-1 bg-black" />
        ) : activeMedia ? (
          <View className="flex-1 items-center justify-center gap-3 bg-[#0C0C0E] px-6">
            <Text
              className="text-center text-sm font-semibold text-primary"
              numberOfLines={1}
            >
              {getDisplayMediaTitle(activeMedia.title)}
            </Text>
            {activeDownload?.status === "downloading" ||
            activeDownload?.status === "paused" ? (
              <View className="items-center gap-1.5">
                <Pressable
                  onPress={() => {
                    if (activeDownload.status === "downloading") {
                      onPauseDownload?.(activeDownload.id);
                    } else {
                      onResumeDownload?.(activeDownload.id);
                    }
                  }}
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.06)",
                    borderColor: "rgba(255, 255, 255, 0.16)",
                    borderWidth: 0.5,
                    minWidth: 168,
                  }}
                  className="relative h-10 flex-row items-center justify-center gap-2 overflow-hidden rounded-xl px-5 active:opacity-80"
                >
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      left: 0,
                      width: `${Math.round(activeDownload.progress * 100)}%`,
                      backgroundColor:
                        activeDownload.status === "downloading"
                          ? "rgba(255, 255, 255, 0.2)"
                          : "rgba(255, 255, 255, 0.1)",
                    }}
                  />
                  {activeDownload.status === "downloading" ? (
                    <Pause size={14} color={THEME.primary} />
                  ) : (
                    <RotateCw size={14} color={THEME.primary} />
                  )}
                  <Text className="text-xs font-semibold tabular-nums text-primary">
                    {activeDownload.status === "downloading"
                      ? `Pause ${Math.round(activeDownload.progress * 100)}%`
                      : `Resume ${Math.round(activeDownload.progress * 100)}%`}
                  </Text>
                </Pressable>
                {activeDownload.status === "downloading" &&
                formatEta(activeDownload.etaSeconds) ? (
                  <Text className="text-[11px] text-secondary/75">
                    {formatEta(activeDownload.etaSeconds)}
                  </Text>
                ) : null}
              </View>
            ) : activeDownload?.status === "error" ? (
              <View className="items-center gap-1.5">
                <Pressable
                  onPress={() => {
                    if (onResumeDownload) {
                      onResumeDownload(activeDownload.id);
                    } else {
                      void onDownloadMedia(activeMedia);
                    }
                  }}
                  style={{
                    backgroundColor: "rgba(248, 113, 113, 0.14)",
                    borderColor: "rgba(248, 113, 113, 0.28)",
                    borderWidth: 0.5,
                  }}
                  className="h-10 flex-row items-center gap-2 rounded-xl px-5 active:opacity-80"
                >
                  <RotateCw size={14} color="#F87171" />
                  <Text className="text-xs font-semibold text-[#F87171]">
                    Retry Download
                  </Text>
                </Pressable>
                <Text
                  className="max-w-[220px] text-center text-[11px] text-secondary/75"
                  numberOfLines={1}
                >
                  {activeDownload.errorMessage ?? "Download failed"}
                </Text>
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
          <View className="flex-1 items-center justify-center gap-2.5 bg-[#0C0C0E]">
            <Film
              size={30}
              strokeWidth={1.5}
              color="rgba(255, 255, 255, 0.45)"
            />
            <Text className="text-[11px] font-medium tracking-wide text-secondary/65">
              {isHost ? "Pick media" : "Waiting..."}
            </Text>
          </View>
        )}
      </View>

      <Modal
        visible={isFullscreen && Boolean(localVideoUri)}
        transparent
        animationType="none"
        statusBarTranslucent
        supportedOrientations={[
          "landscape",
          "landscape-left",
          "landscape-right",
          "portrait",
        ]}
        onRequestClose={exitFullscreen}
      >
        <View className="relative flex-1">
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: "#000000",
              },
              animatedFullscreenBackdropStyle,
            ]}
          />
          <Animated.View
            style={[{ flex: 1 }, animatedFullscreenSurfaceStyle]}
          >
            {localVideoUri && isFullscreen ? renderPlayerSurface(true) : null}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
});
