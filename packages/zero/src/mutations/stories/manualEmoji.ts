import { Array, Hash, Option } from "effect";

export const STORY_MANUAL_EMOJIS = [
  "🌱",
  "🧭",
  "🚀",
  "🛠️",
  "🎯",
  "🧩",
  "🔭",
  "📦",
  "🗺️",
  "💡",
  "🌊",
  "🪴",
  "🏗️",
  "📣",
  "🧪",
  "🔑",
] as const;

export const manualStoryEmoji = (storyId: string) =>
  Option.getOrElse(
    Array.get(STORY_MANUAL_EMOJIS, Math.abs(Hash.string(storyId)) % STORY_MANUAL_EMOJIS.length),
    () => STORY_MANUAL_EMOJIS[0],
  );
