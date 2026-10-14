// i18n-ignore-file: storybook playground
import { Duration } from "effect";

export const formatPlaybackOffset = (ms: number) => {
  const { days, hours, minutes, seconds } = Duration.parts(Duration.millis(ms));

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};
