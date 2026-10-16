import { Option, Schema } from "effect";
import { BetterAuthDefaultIdSchema, Cuid2Schema } from "./validators";

const STRICT_PARSE_OPTIONS = { onExcessProperty: "error" } as const;

export const ApiKeyAccessSchema = Schema.Literal("read", "readWrite");

export type ApiKeyAccess = Schema.Schema.Type<typeof ApiKeyAccessSchema>;

export const ApiKeyMetadataSchema = Schema.Struct({
  access: ApiKeyAccessSchema,
  memberId: Schema.Union(Cuid2Schema, BetterAuthDefaultIdSchema),
});

export type ApiKeyMetadata = Schema.Schema.Type<typeof ApiKeyMetadataSchema>;

/**
 * Prisma and Zero expose API-key metadata as a nullable JSON string. Better Auth
 * works with `ApiKeyMetadataSchema` directly and must not use this storage codec.
 */
export const ApiKeyMetadataStorageSchema = Schema.NullOr(Schema.parseJson(ApiKeyMetadataSchema));

export type ApiKeyMetadataStorage = Schema.Schema.Type<typeof ApiKeyMetadataStorageSchema>;

/** Strict boundary decoder for Better Auth metadata objects. */
export const decodeApiKeyMetadata = Schema.decodeUnknown(
  ApiKeyMetadataSchema,
  STRICT_PARSE_OPTIONS,
);

/** Strict boundary decoder for nullable Prisma and Zero metadata strings. */
export const decodeApiKeyMetadataStorage = Schema.decodeUnknown(
  ApiKeyMetadataStorageSchema,
  STRICT_PARSE_OPTIONS,
);

const decodeApiKeyMetadataStorageOption = Schema.decodeUnknownOption(
  ApiKeyMetadataStorageSchema,
  STRICT_PARSE_OPTIONS,
);

/** Reads valid stored metadata without throwing. */
export const getApiKeyMetadata = (metadata: unknown): ApiKeyMetadata | null =>
  Option.match(decodeApiKeyMetadataStorageOption(metadata), {
    onNone: () => null,
    onSome: (value) => value,
  });

/** Reads the workspace member scope from valid stored metadata. */
export const getApiKeyMemberId = (metadata: unknown): string | null =>
  getApiKeyMetadata(metadata)?.memberId ?? null;

export interface ApiKeyLifecycleSource {
  readonly enabled?: boolean | null;
  readonly expiresAtMillis: number | null;
}

export const apiKeyLifecycle = (
  { enabled, expiresAtMillis }: ApiKeyLifecycleSource,
  now: number,
) => {
  if (enabled === false) return "revoked";
  if (expiresAtMillis !== null && expiresAtMillis <= now) return "expired";

  return "active";
};

export type ApiKeyLifecycle = ReturnType<typeof apiKeyLifecycle>;
