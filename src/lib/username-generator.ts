const ADJECTIVES = [
  "Amber",
  "Cinema",
  "Cobalt",
  "Crimson",
  "Lunar",
  "Midnight",
  "Neon",
  "Obsidian",
  "Quiet",
  "Silver",
  "Solar",
  "Velvet",
];

const NOUNS = [
  "Critic",
  "Director",
  "Frame",
  "Guest",
  "Lens",
  "Projector",
  "Reel",
  "Screen",
  "Viewer",
  "Watcher",
];

export function generateRandomUsername(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const suffix = Math.floor(100 + Math.random() * 899);
  return `${adj}${noun}${suffix}`;
}
