const STABLE_LOCALE = "en-US";

const STABLE_ZONE = "UTC";

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
};

const DAY_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric",
};

const STABLE_DATE = new Intl.DateTimeFormat(STABLE_LOCALE, {
  ...DATE_OPTIONS,
  timeZone: STABLE_ZONE,
});

const STABLE_DAY = new Intl.DateTimeFormat(STABLE_LOCALE, {
  ...DAY_OPTIONS,
  timeZone: STABLE_ZONE,
});

const LOCAL_DAY = new Intl.DateTimeFormat(undefined, DAY_OPTIONS);

const LOCAL_MOMENT = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" });

export const stableViewerDate = (time: string) => STABLE_DATE.format(Date.parse(time));

export const viewerDay = (time: string, local: boolean) =>
  (local ? LOCAL_DAY : STABLE_DAY).format(Date.parse(time));

export const localViewerMoment = (time: string) => LOCAL_MOMENT.format(Date.parse(time));
