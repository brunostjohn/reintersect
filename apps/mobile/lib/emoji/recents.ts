import Storage from "expo-sqlite/kv-store";

const RECENT_EMOJI_KEY = "reintersect::recentEmoji";
const MAX_RECENT_EMOJI = 10;

export const getRecentEmoji = (): string[] => {
  try {
    const raw = Storage.getItemSync(RECENT_EMOJI_KEY);
    if (!raw) {
      return [];
    }

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
};

export const pushRecentEmoji = (native: string): void => {
  const next = [native, ...getRecentEmoji().filter((entry) => entry !== native)].slice(
    0,
    MAX_RECENT_EMOJI,
  );

  Storage.setItemSync(RECENT_EMOJI_KEY, JSON.stringify(next));
};
