const ISO_DATE_LENGTH = 10;

const utcDay = (now: Date) => now.toISOString().slice(0, ISO_DATE_LENGTH);

export interface MemberLocalDayOptions {
  readonly timeZone: string | undefined;
  readonly now: Date;
}

export const memberLocalDay = ({ now, timeZone }: MemberLocalDayOptions) => {
  if (timeZone === undefined) return utcDay(now);

  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return utcDay(now);
  }
};
