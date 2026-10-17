import { DateTime } from "effect";

export const wallClockOf = (zoned: DateTime.Zoned) => DateTime.unsafeMake(DateTime.toDate(zoned));

export const zoneOffsetAt = (zone: DateTime.TimeZone, instant: number) =>
  DateTime.zonedOffset(DateTime.setZone(DateTime.unsafeMake(instant), zone));

export const instantOfWallClock = (zoned: DateTime.Zoned, wall: DateTime.Utc) => {
  const wallMillis = DateTime.toEpochMillis(wall);
  const firstGuess = wallMillis - DateTime.zonedOffset(zoned);

  return wallMillis - zoneOffsetAt(zoned.zone, firstGuess);
};
