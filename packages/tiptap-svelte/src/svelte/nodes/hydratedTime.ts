const STABLE_LOCALE = "en-US";

const STABLE_ZONE = { timeZone: "UTC", timeZoneName: "short" } as const;

export const hydratedTimeFormat = (
  local: Intl.DateTimeFormatOptions,
  stable: Intl.DateTimeFormatOptions,
) => {
  const stableFormat = new Intl.DateTimeFormat(STABLE_LOCALE, { ...stable, ...STABLE_ZONE });

  return (at: number, hydrated: boolean) =>
    hydrated ? new Intl.DateTimeFormat(undefined, local).format(at) : stableFormat.format(at);
};
