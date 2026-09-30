import { Option } from "effect";

const zoneFormatter = Option.liftThrowable(
  (timeZone: string) => new Intl.DateTimeFormat("en-US", { timeZone }),
);

interface PersonCardZoneOptions {
  readonly timeZone: string | null | undefined;
  readonly viewerTimeZone: string;
}

export const personCardTimeZone = ({ timeZone, viewerTimeZone }: PersonCardZoneOptions) =>
  Option.fromNullable(timeZone).pipe(
    Option.filter((zone) => zone !== viewerTimeZone),
    Option.filter((zone) => Option.isSome(zoneFormatter(zone))),
    Option.getOrNull,
  );

interface PersonCardContentOptions {
  readonly factCount: number;
  readonly timeZone: string | null;
}

export const personCardHasContent = ({ factCount, timeZone }: PersonCardContentOptions) =>
  factCount > 0 || timeZone !== null;
