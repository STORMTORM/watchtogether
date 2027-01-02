import {
  CHAT_NOTIFICATION_SOUND,
  SOUNDBOARD,
  type SoundboardEntry,
} from "@/lib/soundboard";
import { createVideoPlayer, type VideoPlayer } from "expo-video";
import { useCallback, useEffect, useRef } from "react";

/**
 * Lightweight soundboard + chat notification audio powered by expo-video so no
 * extra native module or rebuild is required. Mixes audio with the movie
 * without pausing playback.
 */
export function useSoundboard() {
  const playerRef = useRef<VideoPlayer | null>(null);
  const notifyPlayerRef = useRef<VideoPlayer | null>(null);
  const activeTriggerRef = useRef<string | null>(SOUNDBOARD[0]?.trigger ?? null);

  useEffect(() => {
    const initialSource = SOUNDBOARD[0]?.source ?? null;
    const player = createVideoPlayer(initialSource);
    player.loop = false;
    player.audioMixingMode = "mixWithOthers";
    player.staysActiveInBackground = false;
    playerRef.current = player;

    const notifyPlayer = createVideoPlayer(CHAT_NOTIFICATION_SOUND);
    notifyPlayer.loop = false;
    notifyPlayer.audioMixingMode = "mixWithOthers";
    notifyPlayer.staysActiveInBackground = false;
    notifyPlayerRef.current = notifyPlayer;

    return () => {
      playerRef.current = null;
      notifyPlayerRef.current = null;
      try {
        player.release();
      } catch {
        // Ignore release errors on unmount
      }
      try {
        notifyPlayer.release();
      } catch {
        // Ignore release errors on unmount
      }
    };
  }, []);

  const playSound = useCallback((entry: SoundboardEntry) => {
    const player = playerRef.current;
    if (!player) return;

    try {
      if (activeTriggerRef.current !== entry.trigger) {
        activeTriggerRef.current = entry.trigger;
        void player.replaceAsync(entry.source).then(() => {
          if (!playerRef.current) return;
          playerRef.current.currentTime = 0;
          playerRef.current.play();
        });
        return;
      }
      player.currentTime = 0;
      player.play();
    } catch {
      // Ignore playback errors so chat flow is never interrupted
    }
  }, []);

  const playNotification = useCallback(() => {
    const notifyPlayer = notifyPlayerRef.current;
    if (!notifyPlayer) return;

    try {
      notifyPlayer.currentTime = 0;
      notifyPlayer.play();
    } catch {
      // Ignore playback errors so chat flow is never interrupted
    }
  }, []);

  return { playSound, playNotification };
}
