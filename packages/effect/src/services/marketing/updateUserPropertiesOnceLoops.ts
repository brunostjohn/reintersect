import type { PrismaService } from "@reintersect/database";
import type { Loops } from "@/services/loops";
import type { UpdateUserPropertiesOptions } from "@/services/marketing/types";
import { Effect } from "effect";
import { USER_PROPERTY_KEYS } from "@/services/marketing/constants";
import { pickUnsetProperties } from "@/services/marketing/properties";
import { resolveUser } from "@/services/marketing/resolveUser";

/**
 * Sets contact properties only when they are not already present on the Loops
 * contact, and returns the keys that were newly written. Used for "set-once"
 * lifecycle timestamps/flags (e.g. firstPostAt) so callers can emit a milestone
 * event exactly once, the first time the milestone is reached.
 */
export const updateUserPropertiesOnceLoops = Effect.fn(
  "MarketingService.updateUserPropertiesOnce.Loops",
)(function* (opts: UpdateUserPropertiesOptions, loops: Loops, db: PrismaService) {
  const user = yield* resolveUser(opts, db);

  const [existingContact] = yield* loops.findContact({ userId: user.id });

  const { properties, written } = pickUnsetProperties(opts, USER_PROPERTY_KEYS, existingContact);

  yield* loops.updateContactIfPresent({ userId: user.id, email: user.email, properties });

  return written;
});
