import { Duration } from "effect";

export const LIVE_TOPIC_FRESH = Duration.minutes(5);

export interface LiveTopicOptions {
  readonly headline: string | null;
  readonly headlineAt: number | null;
  readonly nowMs: number;
}

export const liveTopic = ({ headline, headlineAt, nowMs }: LiveTopicOptions) => {
  const text = headline?.trim() ?? "";

  if (text === "" || headlineAt === null) return null;
  if (nowMs - headlineAt > Duration.toMillis(LIVE_TOPIC_FRESH)) return null;

  return text;
};
