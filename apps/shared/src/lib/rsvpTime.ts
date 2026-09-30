const STABLE_LOCALE = "en-US";

const INVITE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
};

const STABLE_INVITE_TIME = new Intl.DateTimeFormat(STABLE_LOCALE, {
  ...INVITE_TIME_OPTIONS,
  timeZone: "UTC",
});

const LOCAL_INVITE_TIME = new Intl.DateTimeFormat(undefined, INVITE_TIME_OPTIONS);

export const formatInviteTime = (at: number, local: boolean) =>
  (local ? LOCAL_INVITE_TIME : STABLE_INVITE_TIME).format(at);
