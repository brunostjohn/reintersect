import type { PrismaService } from "@reintersect/database";
import type { BetterAuth } from "#services/index";
import { Headers as EffectHeaders } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";
import { vi } from "vitest";
import { ReadOnlyApiKeyMiddlewareImpl } from "#middleware/apiKey/readOnly/implementation";
import { ReadWriteApiKeyMiddlewareImpl } from "#middleware/apiKey/readWrite/implementation";
import { assertApiKeyAccess } from "#middleware/apiKey/shared";

vi.mock("#services/index", () => ({ BetterAuth: class BetterAuthMock {} }));
vi.mock("#utils", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    extractHeaders: (headers: Record<string, string>) => EffectModule.succeed(new Headers(headers)),
  };
});

const API_KEY_HEADERS = EffectHeaders.fromInput({
  "x-reintersect-api-key": "rei_test",
});
const MEMBER_ID = createId();

const createAuth = (metadata: unknown) =>
  ({
    apiKey: {
      verify: () =>
        Effect.succeed({
          error: null,
          key: {
            id: "api-key-1",
            metadata,
            referenceId: "user-1",
          },
          valid: true,
        }),
    },
  }) as unknown as BetterAuth;

const createDb = () =>
  ({
    member: {
      findUnique: () =>
        Effect.succeed({
          id: MEMBER_ID,
          organization: { id: "workspace-1" },
        }),
    },
    subscription: {
      findFirst: () => Effect.succeed({ id: "subscription-1" }),
    },
    user: {
      findUnique: () => Effect.succeed({ id: "user-1" }),
    },
  }) as unknown as PrismaService;

const metadataWithAccess = (access: unknown) => ({ access, memberId: MEMBER_ID });

const runReadMiddleware = (access: unknown) =>
  ReadOnlyApiKeyMiddlewareImpl(
    createAuth(metadataWithAccess(access)),
    createDb(),
  )({
    headers: API_KEY_HEADERS,
  });

const runWriteMiddleware = (access: unknown) =>
  ReadWriteApiKeyMiddlewareImpl(
    createAuth(metadataWithAccess(access)),
    createDb(),
  )({
    headers: API_KEY_HEADERS,
  });

describe("assertApiKeyAccess", () => {
  it.effect("allows both canonical access levels to read", () =>
    Effect.forEach(["read", "readWrite"] as const, (access) => assertApiKeyAccess(access, "read"), {
      discard: true,
    }),
  );

  it.effect("allows readWrite access to write", () => assertApiKeyAccess("readWrite", "readWrite"));

  it.effect("rejects read access on write routes", () =>
    Effect.gen(function* () {
      const error = yield* assertApiKeyAccess("read", "readWrite").pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(error.message).toBe("You are not authorized to access this resource");
    }),
  );
});

describe("API-key middleware access", () => {
  it.effect("accepts both canonical access levels for reads", () =>
    Effect.forEach(
      ["read", "readWrite"] as const,
      (access) =>
        runReadMiddleware(access).pipe(
          Effect.tap((principal) => Effect.sync(() => expect(principal.access).toBe(access))),
        ),
      { discard: true },
    ),
  );

  it.effect("requires exact readWrite access for writes", () =>
    Effect.gen(function* () {
      const principal = yield* runWriteMiddleware("readWrite");
      const error = yield* runWriteMiddleware("read").pipe(Effect.flip);

      expect(principal.access).toBe("readWrite");
      expect(error._tag).toBe("UnauthorizedError");
    }),
  );

  it.effect("rejects uppercase access metadata without compatibility decoding", () =>
    Effect.forEach(
      ["Read", "ReadWrite"] as const,
      (access) =>
        runReadMiddleware(access).pipe(
          Effect.flip,
          Effect.tap((error) => Effect.sync(() => expect(error._tag).toBe("GenericError"))),
        ),
      { discard: true },
    ),
  );
});
