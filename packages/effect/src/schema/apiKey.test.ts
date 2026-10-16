import { createId } from "@paralleldrive/cuid2";
import { Effect, Schema } from "effect";
import { describe, expect, test } from "vitest";
import {
  ApiKeyAccessSchema,
  ApiKeyMetadataStorageSchema,
  apiKeyLifecycle,
  decodeApiKeyMetadata,
  decodeApiKeyMetadataStorage,
  getApiKeyMemberId,
} from "./apiKey";

const MEMBER_ID = createId();

const expectDecodeFailure = (effect: ReturnType<typeof decodeApiKeyMetadata>) => {
  expect(Effect.runSyncExit(effect)._tag).toBe("Failure");
};

const expectStorageDecodeFailure = (effect: ReturnType<typeof decodeApiKeyMetadataStorage>) => {
  expect(Effect.runSyncExit(effect)._tag).toBe("Failure");
};

describe("ApiKeyAccessSchema", () => {
  test.each(["read", "readWrite"] as const)("accepts %s access", (access) => {
    expect(Schema.decodeUnknownSync(ApiKeyAccessSchema)(access)).toBe(access);
  });

  test("rejects unsupported access", () => {
    expect(() => Schema.decodeUnknownSync(ApiKeyAccessSchema)("Admin")).toThrow();
  });
});

describe("ApiKeyMetadataSchema", () => {
  test("decodes valid Better Auth metadata objects", () => {
    expect(
      Effect.runSync(decodeApiKeyMetadata({ access: "readWrite", memberId: MEMBER_ID })),
    ).toEqual({
      access: "readWrite",
      memberId: MEMBER_ID,
    });
  });

  test("rejects missing access", () => {
    expectDecodeFailure(decodeApiKeyMetadata({ memberId: MEMBER_ID }));
  });

  test("rejects missing memberId", () => {
    expectDecodeFailure(decodeApiKeyMetadata({ access: "read" }));
  });

  test("accepts member ids from Better Auth's default generator", () => {
    const memberId = "Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z";

    expect(Effect.runSync(decodeApiKeyMetadata({ access: "read", memberId }))).toEqual({
      access: "read",
      memberId,
    });
  });

  test("rejects invalid memberId", () => {
    expectDecodeFailure(decodeApiKeyMetadata({ access: "read", memberId: "not-a-cuid" }));
  });

  test("rejects unsupported access", () => {
    expectDecodeFailure(decodeApiKeyMetadata({ access: "Admin", memberId: MEMBER_ID }));
  });

  test("rejects non-string access", () => {
    expectDecodeFailure(decodeApiKeyMetadata({ access: 1, memberId: MEMBER_ID }));
  });

  test("rejects excess properties", () => {
    expectDecodeFailure(decodeApiKeyMetadata({ access: "read", admin: true, memberId: MEMBER_ID }));
  });
});

describe("ApiKeyMetadataStorageSchema", () => {
  test.each(["read", "readWrite"] as const)("round-trips %s access as JSON", (access) => {
    const encoded = Schema.encodeSync(ApiKeyMetadataStorageSchema)({ access, memberId: MEMBER_ID });

    expect(encoded).toBe(`{"access":"${access}","memberId":"${MEMBER_ID}"}`);
    expect(Effect.runSync(decodeApiKeyMetadataStorage(encoded))).toEqual({
      access,
      memberId: MEMBER_ID,
    });
  });

  test("round-trips null", () => {
    expect(Schema.encodeSync(ApiKeyMetadataStorageSchema)(null)).toBeNull();
    expect(Effect.runSync(decodeApiKeyMetadataStorage(null))).toBeNull();
  });

  test("rejects malformed JSON", () => {
    expectStorageDecodeFailure(decodeApiKeyMetadataStorage("{not-json}"));
  });

  test("rejects double-encoded metadata", () => {
    const metadata = JSON.stringify({ access: "read", memberId: MEMBER_ID });

    expectStorageDecodeFailure(decodeApiKeyMetadataStorage(JSON.stringify(metadata)));
  });

  test.each(["readOnly", "write"] as const)("rejects noncanonical %s access", (access) => {
    expectStorageDecodeFailure(
      decodeApiKeyMetadataStorage(JSON.stringify({ access, memberId: MEMBER_ID })),
    );
  });

  test("rejects missing access", () => {
    expectStorageDecodeFailure(
      decodeApiKeyMetadataStorage(JSON.stringify({ memberId: MEMBER_ID })),
    );
  });

  test("rejects missing memberId", () => {
    expectStorageDecodeFailure(decodeApiKeyMetadataStorage('{"access":"read"}'));
  });

  test("rejects unsupported access", () => {
    expectStorageDecodeFailure(
      decodeApiKeyMetadataStorage(JSON.stringify({ access: "Admin", memberId: MEMBER_ID })),
    );
  });

  test("rejects non-string access", () => {
    expectStorageDecodeFailure(
      decodeApiKeyMetadataStorage(JSON.stringify({ access: 1, memberId: MEMBER_ID })),
    );
  });

  test("rejects excess properties", () => {
    expectStorageDecodeFailure(
      decodeApiKeyMetadataStorage(
        JSON.stringify({ access: "read", admin: true, memberId: MEMBER_ID }),
      ),
    );
  });
});

describe("getApiKeyMemberId", () => {
  test("returns the member scope from valid stored metadata", () => {
    expect(getApiKeyMemberId(JSON.stringify({ access: "read", memberId: MEMBER_ID }))).toBe(
      MEMBER_ID,
    );
  });

  test.each([null, undefined, "{not-json}", '{"access":"read"}'])(
    "returns null for unscoped or invalid metadata",
    (metadata) => {
      expect(getApiKeyMemberId(metadata)).toBeNull();
    },
  );
});

describe("apiKeyLifecycle", () => {
  const NOW = Date.parse("2026-10-12T00:00:00.000Z");

  test("revocation wins over expiry", () => {
    expect(apiKeyLifecycle({ enabled: false, expiresAtMillis: NOW - 1 }, NOW)).toBe("revoked");
  });

  test("a key expires at its deadline", () => {
    expect(apiKeyLifecycle({ enabled: true, expiresAtMillis: NOW }, NOW)).toBe("expired");
    expect(apiKeyLifecycle({ enabled: null, expiresAtMillis: NOW - 1 }, NOW)).toBe("expired");
  });

  test("a key without a passed deadline stays active", () => {
    expect(apiKeyLifecycle({ enabled: true, expiresAtMillis: null }, NOW)).toBe("active");
    expect(apiKeyLifecycle({ enabled: null, expiresAtMillis: NOW + 1 }, NOW)).toBe("active");
  });
});
