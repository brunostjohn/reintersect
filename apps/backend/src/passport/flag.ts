import type { PassportViewer } from "./types";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

const PASSPORT_FLAG = "passport";

export const passportEnabled = Effect.fn("passport.enabled")(function* ({
  org,
  user,
}: Pick<PassportViewer, "org" | "user">) {
  const posthog = yield* PosthogService;

  if (dev) return true;

  return yield* posthog
    .isFeatureEnabled(PASSPORT_FLAG, {
      distinctId: user.id,
      groups: { organization: org.id },
      personProperties: { email: user.email },
    })
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not evaluate the passport flag", cause).pipe(Effect.as(false)),
      ),
    );
});
