import { m } from "@reintersect/copy/messages";

export const getDayKey = (timestamp: Date | number | string) => {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);

  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

const dayLabelCache = new Map<string, string>();

const dayLabelFor = (dayKey: string, timestamp: number | string, format: "weekday" | "date") => {
  const cacheKey = `${format}:${dayKey}`;
  const cached = dayLabelCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const label =
    format === "weekday"
      ? new Date(timestamp).toLocaleDateString("en-US", { weekday: "long" })
      : new Date(timestamp).toLocaleDateString("en-US", {
          year: "numeric",
          month: "long",
          day: "numeric",
        });
  dayLabelCache.set(cacheKey, label);

  return label;
};

const dayKeyDaysAgo = (daysAgo: number) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);

  return getDayKey(date);
};

export const getDayGroupLabel = (dayKey: string, timestamp: number | string) => {
  if (dayKey === dayKeyDaysAgo(0)) return m.sidebar_chrome_day_group_today();
  if (dayKey === dayKeyDaysAgo(1)) return m.sidebar_chrome_day_group_yesterday();

  if (dayKey === dayKeyDaysAgo(2) || dayKey === dayKeyDaysAgo(3)) {
    return dayLabelFor(dayKey, timestamp, "weekday");
  }

  return dayLabelFor(dayKey, timestamp, "date");
};
