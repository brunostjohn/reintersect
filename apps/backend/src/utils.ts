import { createId } from "@paralleldrive/cuid2";
import { createHmac } from "crypto";
import slugify from "slugify";
import { createRedis, redis } from "./db";
import { dev } from "./dev";
import { Config, Effect, Redacted, Option } from "effect";
import { PrismaService, PrismaConnectionError } from "@reintersect/database";
import { PersistedFile } from "@effect/platform/Multipart";
import { FileSystem } from "@effect/platform";
import { S3Service } from "./services";
import { GenericError, HashError, MeilisearchError } from "./errors";
import { generateTenantToken } from "meilisearch/token";
import type { TenantTokenGeneratorOptions } from "meilisearch";
export { dev };

export * from "./effectUtils";

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon") => {
  const subdomain = process.env.APP_STAGE as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const objectIf = <T>(expr: boolean, obj: T | undefined): T | undefined => {
  if (!expr) return undefined;
  return obj;
};

export const appUrl = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`
  : resolveRootSubdomain("dashboard");

export const backendUrl = dev ? "http://localhost:3000" : resolveRootSubdomain("api");

export const createPubSub = async (channel: string, onError?: (err: Error) => void) => {
  const pub = redis;
  const sub = createRedis();

  await sub.subscribe(channel, (err) => {
    if (err) {
      onError?.(err);
    }
  });

  return { pub, sub };
};

export const genOrgSlug = (
  name: string,
  id?: string,
  attempts = 0,
): Effect.Effect<string, PrismaConnectionError, PrismaService> =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const slugMaybe = slugify(name, {
      lower: true,
      remove: /[^a-zA-Z0-9\d:]/g,
      strict: true,
      trim: true,
    });

    const slugAttempts = `${slugMaybe}-${attempts}`;

    const slug = yield* db.organization.findFirst({
      where: {
        slug: attempts > 0 ? slugAttempts : slugMaybe,
      },
      select: {
        slug: true,
        id: true,
      },
    });

    if (slug) {
      return yield* genOrgSlug(name, id, attempts + 1);
    }

    return attempts > 0 ? slugAttempts : slugMaybe;
  });

export const uploadUserImage = Effect.fn("utils.uploadUserImage")(function* (
  { path, contentType }: PersistedFile,
  userId: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const { uploadFile } = yield* S3Service;

  const file = yield* fs
    .readFile(path)
    .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));
  const key = `userProfiles/${userId}/${createId()}.${contentType.split("/")[1]}`;

  yield* uploadFile({
    key,
    file,
  });

  return key;
});

export const uploadOrgImage = Effect.fn("utils.uploadOrgImage")(function* (
  { path, contentType }: PersistedFile,
  orgId: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const { uploadFile } = yield* S3Service;

  const file = yield* fs
    .readFile(path)
    .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));
  const key = `orgProfiles/${orgId}/${createId()}.${contentType.split("/")[1]}`;

  yield* uploadFile({
    key,
    file,
  });

  return key;
});

export const createIntercomHash = Effect.fn("utils.createIntercomHash")(function* (userId: string) {
  const key = yield* Config.redacted("INTERCOM_HMAC_KEY").pipe(
    Effect.mapError(() => new HashError({ message: "Failed to get Intercom hash key" })),
  );

  const hash = yield* Effect.try({
    try: () => createHmac("sha256", Redacted.value(key)).update(userId).digest("hex"),
    catch: () => new HashError({ message: "Failed to create Intercom hash" }),
  });

  return hash;
});

export const createFeaturebaseHash = Effect.fn("utils.createFeaturebaseHash")(function* (
  userId: string,
) {
  const key = yield* Config.redacted("FEATUREBASE_USER_HASH_KEY").pipe(
    Effect.mapError(() => new HashError({ message: "Failed to get Featurebase hash key" })),
  );

  const hash = yield* Effect.try({
    try: () => createHmac("sha256", Redacted.value(key)).update(userId).digest("hex"),
    catch: () => new HashError({ message: "Failed to create Featurebase hash" }),
  });

  return hash;
});

export const generateMeilisearchToken = Effect.fn("utils.generateMeilisearchToken")(function* (
  options: TenantTokenGeneratorOptions,
) {
  return yield* Effect.tryPromise({
    try: async () => await generateTenantToken(options),
    catch: (error) => new MeilisearchError({ originalError: Option.some(error) }),
  });
});

export const validatePaid = async (orgId: string) => {
  // TEMPORARILY DISABLED UNTIL MIGRATION IS COMPLETED
  //
  // const { result: subscription } = await db.subscription.findFirst({
  //   where: {
  //     referenceId: orgId,
  //     status: {
  //       in: ["active", "past_due"],
  //     },
  //   },
  //   orderBy: {
  //     createdAt: "desc",
  //   },
  //   take: 1,
  // });

  // if (!subscription) {
  //   return new Response("Unauthorized", { status: 401 });
  // }

  return null;
};
