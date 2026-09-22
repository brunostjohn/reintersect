import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "@effect/vitest";
import { Effect, TestClock } from "effect";
import {
  ATTACHMENT_CREDENTIAL_PATH,
  ATTACHMENT_PROFILE,
  mintAttachmentCredentials,
} from "./codingWorkspaceAttachmentCredentials";

const options = {
  endpoint: "https://account123.eu.r2.cloudflarestorage.com",
  bucket: "attachments",
  accessKeyId: "read-access",
  secretAccessKey: "parent-secret",
  organizationId: "org-1",
  conversationId: "conversation-1",
};

describe("conversation-scoped R2 credentials", () => {
  it.effect("signs a one-hour read-only JWT scoped to one bucket and exact prefix", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_800_000_000_000);
      const credentials = yield* mintAttachmentCredentials(options);
      const jwt = Buffer.from(credentials.SessionToken, "base64").toString().slice(4);
      const [header, payload, signature] = jwt.split(".");

      expect(Buffer.from(credentials.SessionToken, "base64").toString()).toMatch(/^jwt\//);
      expect(JSON.parse(Buffer.from(header ?? "", "base64url").toString())).toEqual({
        alg: "HS256",
        typ: "JWT",
      });
      expect(JSON.parse(Buffer.from(payload ?? "", "base64url").toString())).toEqual({
        bucket: "attachments",
        scope: "object-read-only",
        paths: { prefixPaths: ["org-1/conversation-1/"], objectPaths: [] },
        sub: "account123",
        iss: "read-access",
        aud: "account123.eu.r2.cloudflarestorage.com",
        iat: 1_800_000_000,
        exp: 1_800_003_600,
      });
      expect(signature).toBe(
        createHmac("sha256", options.secretAccessKey)
          .update(`${header}.${payload}`)
          .digest("base64url"),
      );
      expect(credentials.SecretAccessKey).toBe(createHash("sha256").update(jwt).digest("hex"));
      expect(credentials.SecretAccessKey).not.toBe(options.secretAccessKey);
      expect(credentials.Expiration).toBe(new Date(1_800_003_600_000).toISOString());
      expect(credentials.Version).toBe(1);
      expect(JSON.stringify(credentials)).not.toContain(options.secretAccessKey);
    }),
  );

  it.effect("issues different credentials for another conversation, organization, or bucket", () =>
    Effect.gen(function* () {
      const original = yield* mintAttachmentCredentials(options);
      yield* Effect.forEach(
        [
          { ...options, conversationId: "conversation-2" },
          { ...options, organizationId: "org-2" },
          { ...options, bucket: "another-bucket" },
        ],
        (scope) =>
          mintAttachmentCredentials(scope).pipe(
            Effect.tap((credentials) =>
              Effect.sync(() => {
                expect(credentials.SessionToken).not.toBe(original.SessionToken);
                expect(credentials.SecretAccessKey).not.toBe(original.SecretAccessKey);
              }),
            ),
          ),
      );
    }),
  );

  it.effect("rejects endpoints or identities that could widen or redirect the scope", () =>
    Effect.forEach(
      [
        { ...options, endpoint: "https://not-r2.example.com" },
        { ...options, endpoint: "https://account123.r2.cloudflarestorage.com/bucket" },
        { ...options, endpoint: "http://account123.r2.cloudflarestorage.com" },
        { ...options, organizationId: "" },
        { ...options, organizationId: "org/../other" },
        { ...options, conversationId: "conversation/" },
      ],
      (scope) =>
        mintAttachmentCredentials(scope).pipe(
          Effect.flip,
          Effect.tap((error) =>
            Effect.sync(() => {
              expect(error._tag).toBe("CodingWorkspaceAttachmentCredentialError");
            }),
          ),
        ),
    ),
  );
  it.effect("normalizes deployment configuration whitespace before signing", () =>
    Effect.gen(function* () {
      const canonical = yield* mintAttachmentCredentials(options);
      const padded = yield* mintAttachmentCredentials({
        ...options,
        endpoint: ` ${options.endpoint}\n`,
        accessKeyId: `${options.accessKeyId}\n`,
        secretAccessKey: `${options.secretAccessKey}\n`,
        bucket: `${options.bucket}\n`,
      });

      expect(padded).toEqual(canonical);
    }),
  );

  it("reads the mount profile the sandbox image bakes beside the credentials", () => {
    const baked = readFileSync(
      createRequire(import.meta.url).resolve(
        "@reintersect/sandbox-image/runtime/attachments-config",
      ),
      "utf8",
    );

    expect(baked).toBe(
      `[profile ${ATTACHMENT_PROFILE}]\ncredential_process = /bin/cat ${ATTACHMENT_CREDENTIAL_PATH}\nregion = auto\n`,
    );
  });
});
