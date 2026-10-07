import type { replayIntegration } from "@sentry/sveltekit";
import { Predicate } from "effect";
import { redactBearerValues } from "./bearerUrls";

export const isKlipyRequest = (url: unknown) =>
  Predicate.isString(url) && url.startsWith("https://api.klipy.com/");

export const filterReplayEvent: NonNullable<
  NonNullable<Parameters<typeof replayIntegration>[0]>["beforeAddRecordingEvent"]
> = (event) => {
  if (event.data.tag === "performanceSpan" && isKlipyRequest(event.data.payload.description)) {
    return null;
  }

  return redactBearerValues(event);
};
