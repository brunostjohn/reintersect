import type { Loops } from "@/services/loops";
import type { Event } from "@/services/marketing/events";
import type { CaptureEventOptions } from "@/services/marketing/types";
import { Effect } from "effect";
import { buildEventProperties } from "@/services/marketing/properties";

export const captureEvent = Effect.fn("MarketingService.captureEvent")(function* <
  E extends Event,
  CaptureEventOptionsType extends CaptureEventOptions<E>,
>(event: E, options: CaptureEventOptionsType, loops: Loops) {
  const userId = "user" in options ? options.user.id : options.userId;
  const email = "user" in options ? options.user.email : undefined;

  yield* loops.sendEvent({
    eventName: event,
    userId,
    email,
    eventProperties: buildEventProperties(options, { omit: ["user", "userId"] }),
  });
});
