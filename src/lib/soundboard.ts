export interface SoundboardEntry {
  trigger: string;
  source: number;
}

export const CHAT_NOTIFICATION_SOUND: number = require("../../assets/sounds/chat-notify.mp3");

export const SOUNDBOARD: SoundboardEntry[] = [
  {
    trigger: "pewpew",
    source: require("../../assets/sounds/pewpew.mp3"),
  },
];

export function matchSoundboard(text: string): SoundboardEntry | null {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return null;
  return SOUNDBOARD.find((entry) => normalized.includes(entry.trigger)) ?? null;
}
