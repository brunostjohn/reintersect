import "../sst-env.d";
import type { Resource } from "sst";
import { Context, Effect, Layer, Config, Option, Data, ConfigError } from "effect";
import { FileSystem } from "@effect/platform";
import crypto from "crypto";
import { env } from "process";
import { PlatformError } from "@effect/platform/Error";

export class ResourceService extends Context.Tag("ResourceService")<
  ResourceService,
  {
    get: <R extends keyof Resource>(
      key: R
    ) => Effect.Effect<
      Resource[R],
      | AppResourcesDoNotExistError
      | ResourceNotLinkedError
      | PlatformError
      | ConfigError.ConfigError
      | unknown
    >;
  }
>() {}

export class AppResourcesDoNotExistError extends Data.TaggedError(
  "AppResourcesDoNotExistError"
)<{}> {}
export class ResourceNotLinkedError extends Data.TaggedError("ResourceNotLinkedError")<{
  key: keyof Resource;
}> {}

export const ResourceLayer = Layer.effect(
  ResourceService,
  Effect.gen(function* () {
    const raw = {
      // @ts-expect-error - following their code
      ...globalThis.$SST_LINKS,
    };

    const resourcesJson = (yield* Config.option(Config.string("SST_RESOURCES_JSON"))).pipe(
      Option.map((text) => JSON.parse(text))
    );
    if (Option.isSome(resourcesJson)) {
      yield* Effect.sync(() => Object.assign(raw, resourcesJson.value));
    }

    const sstKeyFile = yield* Config.option(Config.string("SST_KEY_FILE"));
    const sstKey = yield* Config.option(Config.string("SST_KEY"));

    yield* Option.all([sstKey, sstKeyFile]).pipe(
      Option.match({
        onSome: ([sstKey, sstKeyFile]) =>
          Effect.gen(function* () {
            const key = yield* Effect.sync(() => Buffer.from(sstKey, "base64"));
            const fs = yield* FileSystem.FileSystem;
            const encryptedData = yield* fs.readFile(sstKeyFile);
            yield* Effect.sync(() => {
              const nonce = Buffer.alloc(12, 0);
              const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
              const authTag = encryptedData.subarray(-16);
              const actualCiphertext = encryptedData.subarray(0, -16);
              decipher.setAuthTag(authTag);
              let decrypted = decipher.update(actualCiphertext);
              decrypted = Buffer.concat([decrypted, decipher.final()]);
              const decryptedData = JSON.parse(decrypted.toString());
              Object.assign(raw, decryptedData);
            });
          }),
        onNone: () => Effect.succeed(undefined),
      })
    );

    for (const [key, value] of Object.entries({ ...env, ...globalThis.process?.env })) {
      if (key.startsWith("SST_RESOURCE_") && value) {
        raw[key.slice("SST_RESOURCE_".length)] = JSON.parse(value);
      }
    }

    return {
      get: <R extends keyof Resource, FoundResource extends Resource[R]>(key: R) =>
        Effect.gen(function* () {
          if (!(key in raw)) {
            const appResourcesExist = (yield* Config.option(
              Config.string("SST_RESOURCE_App")
            )).pipe(Option.isSome);

            if (!appResourcesExist) yield* Effect.fail(new AppResourcesDoNotExistError());

            yield* Effect.fail(new ResourceNotLinkedError({ key }));
          }

          return yield* Effect.succeed(raw[key] as FoundResource);
        }),
    };
  })
);
