const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const YEAR_DAYS = 365;

const RELATIVE_DAYS = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "narrow" });

export const relativeDayLabel = (at: number) => {
  const days = Math.round((at - Date.now()) / DAY_MS);
  const elapsed = Math.abs(days);

  if (elapsed < WEEK_DAYS) return RELATIVE_DAYS.format(days, "day");
  if (elapsed < MONTH_DAYS) return RELATIVE_DAYS.format(Math.round(days / WEEK_DAYS), "week");
  if (elapsed < YEAR_DAYS) return RELATIVE_DAYS.format(Math.round(days / MONTH_DAYS), "month");

  return RELATIVE_DAYS.format(Math.round(days / YEAR_DAYS), "year");
};
