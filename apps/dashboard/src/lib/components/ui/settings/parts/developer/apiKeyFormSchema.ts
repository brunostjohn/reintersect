import type { ApiKeyExpiry } from "$lib/components/ui/settings/parts/developer/types";
import { ApiKeyAccessSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const ApiKeyExpirySchema = Schema.Literal("Never", "30", "90", "365");

const SECONDS_PER_DAY = 24 * 60 * 60;

export const apiKeyExpiryToSeconds = (expiry: ApiKeyExpiry): number | null =>
  expiry === "Never" ? null : Number(expiry) * SECONDS_PER_DAY;

export const ApiKeyFormSchema = Schema.Struct({
  name: Schema.Trim.pipe(
    Schema.minLength(1, { message: () => "Name is required" }),
    Schema.maxLength(32, { message: () => "Name must be 32 characters or fewer" }),
  ),
  expiry: ApiKeyExpirySchema,
  metadata: Schema.Struct({
    access: ApiKeyAccessSchema,
  }),
}).pipe(Schema.mutable);

export const createApiKeyFormDefaults = () =>
  ({
    expiry: "90",
    metadata: { access: "read" },
    name: "",
  }) as const satisfies Schema.Schema.Encoded<typeof ApiKeyFormSchema>;
