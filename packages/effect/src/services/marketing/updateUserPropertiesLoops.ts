import type { PrismaService } from "@reintersect/database";
import type { Loops } from "@/services/loops";
import type { UpdateUserPropertiesOptions } from "@/services/marketing/types";
import { Effect } from "effect";
import { USER_PROPERTY_KEYS } from "@/services/marketing/constants";
import { pickProperties } from "@/services/marketing/properties";
import { resolveUser } from "@/services/marketing/resolveUser";

export const updateUserPropertiesLoops = Effect.fn("MarketingService.updateUserProperties.Loops")(
  function* (opts: UpdateUserPropertiesOptions, loops: Loops, db: PrismaService) {
    const user = yield* resolveUser(opts, db);

    yield* loops.updateContact({
      userId: user.id,
      email: user.email,
      properties: pickProperties(opts, USER_PROPERTY_KEYS),
    });
  },
);
