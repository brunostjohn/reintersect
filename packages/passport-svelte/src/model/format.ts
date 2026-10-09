const MONTH_YEAR = new Intl.DateTimeFormat(undefined, {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const WEEK_DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const NUMERAL = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

export const formatMonthYear = (ms: number) => MONTH_YEAR.format(ms);

export const formatWeekDate = (ms: number) => WEEK_DATE.format(ms);

export const formatNumeral = (value: number) => NUMERAL.format(value);
