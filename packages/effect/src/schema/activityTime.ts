export type ActivityTimeBucket = "today" | "yesterday" | "thisWeek" | "earlier";

const DAY_MS = 86_400_000;

const startOfDay = (time: number) => {
  const day = new Date(time);

  day.setHours(0, 0, 0, 0);

  return day.getTime();
};

export const activityTimeBucket = (at: number, now: number): ActivityTimeBucket => {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);

  if (days <= 0) return "today";
  if (days === 1) return "yesterday";

  return days < 7 ? "thisWeek" : "earlier";
};
