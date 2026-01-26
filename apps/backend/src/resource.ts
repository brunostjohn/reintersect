import "../sst-env.d";
import type { Resource as SSTResource } from "sst";
import { Effect, Config, Option, Data, Redacted } from "effect";
import { FileSystem } from "@effect/platform";
import crypto from "crypto";
import { env } from "process";
import { BunFileSystem } from "@effect/platform-bun";

export class AppResourcesDoNotExistError extends Data.TaggedError("AppResourcesDoNotExistError")<{
  readonly key: keyof SSTResource;
  readonly message?: string;
}> {}
export class ResourceNotLinkedError extends Data.TaggedError("ResourceNotLinkedError")<{
  readonly key: keyof SSTResource;
  readonly message?: string;
}> {}

export class Resource extends Effect.Service<Resource>()("@reintersect/backend/resource/Resource", {
  effect: Effect.gen(function* () {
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

    const zipped = Option.all([sstKey, sstKeyFile]);

    if (Option.isSome(zipped)) {
      const [sstKey, sstKeyFile] = yield* zipped;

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
    }

    for (const [key, value] of Object.entries({ ...env, ...globalThis.process?.env })) {
      if (key.startsWith("SST_RESOURCE_") && value) {
        raw[key.slice("SST_RESOURCE_".length)] = JSON.parse(value);
      }
    }

    return {
      get: Effect.fn("resource.get")(function* <
        R extends keyof SSTResource,
        FoundResource extends SSTResource[R],
      >(key: R) {
        if (!(key in raw)) {
          const appResourcesExist = (yield* Config.option(Config.string("SST_RESOURCE_App"))).pipe(
            Option.isSome
          );

          if (!appResourcesExist)
            return yield* Effect.fail(
              new AppResourcesDoNotExistError({ key, message: "App resources do not exist" })
            );

          return yield* Effect.fail(
            new ResourceNotLinkedError({ key, message: `Resource not linked: ${key}` })
          );
        }

        return yield* Effect.succeed(Redacted.make(raw[key] as FoundResource));
      }),
    };
  }),
  dependencies: [BunFileSystem.layer],
}) {}
