import { Either, Redacted, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  REINTERSECT_APP_ENV_VALUE_MAX_BYTES,
  ReintersectAppEnvVarPathSchema,
  ReintersectAppSavedEnvVarSchema,
  ReintersectAppSetEnvVarPayloadSchema,
} from "./env";
import { ReintersectAppDeveloperPrincipalSchema } from "./server";

const decodePayload = Schema.decodeUnknownEither(ReintersectAppSetEnvVarPayloadSchema);

describe("app env contract", () => {
  it("keeps set values redacted and rejects oversized, NUL or excess input", () => {
    const decoded = decodePayload({ value: "tok_live", secret: true });

    expect(Either.map(decoded, ({ value }) => Redacted.value(value))).toEqual(
      Either.right("tok_live"),
    );
    expect(Either.isLeft(decodePayload({ value: "", secret: true }))).toBe(true);
    expect(Either.isLeft(decodePayload({ value: "a\0b", secret: false }))).toBe(true);
    expect(
      Either.isLeft(
        decodePayload({ value: "é".repeat(REINTERSECT_APP_ENV_VALUE_MAX_BYTES), secret: false }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decodePayload({ value: "x", secret: false, target: "production" }))).toBe(
      true,
    );
  });

  it("addresses one key per target", () => {
    const decodePath = Schema.decodeUnknownEither(ReintersectAppEnvVarPathSchema);

    expect(
      Either.isRight(decodePath({ appId: "app-id", target: "production", key: "API_TOKEN" })),
    ).toBe(true);
    expect(
      Either.isLeft(decodePath({ appId: "app-id", target: "staging", key: "API_TOKEN" })),
    ).toBe(true);
    expect(Either.isLeft(decodePath({ appId: "app-id", target: "preview", key: "9LIVES" }))).toBe(
      true,
    );
  });

  it("reads saved env vars without values and tolerates new warnings", () => {
    const saved = Schema.decodeUnknownSync(ReintersectAppSavedEnvVarSchema)({
      key: "API_TOKEN",
      target: "production",
      secret: true,
      updatedAt: "2026-10-04T12:00:00.000Z",
      runtimeWarning: "rollout-paused",
    });

    expect(saved).toEqual({
      key: "API_TOKEN",
      target: "production",
      secret: true,
      updatedAt: new Date("2026-10-04T12:00:00.000Z"),
      runtimeWarning: "rollout-paused",
    });
  });

  it("carries the deploy token's ref, sha and preview restriction on the developer principal", () => {
    const principal = {
      kind: "deploy",
      appId: "app-id",
      workspaceId: "workspace-id",
      repository: "acme/deploys",
      ref: "refs/pull/7/merge",
      sha: "0123456789abcdef0123456789abcdef01234567",
      previewOnly: true,
    };
    const decode = Schema.decodeUnknownEither(ReintersectAppDeveloperPrincipalSchema);

    expect(decode(principal)).toEqual(Either.right(principal));
    expect(Either.isLeft(decode({ ...principal, previewOnly: undefined }))).toBe(true);
  });

  it("carries the member and conversation of an agent builder principal", () => {
    const principal = {
      kind: "agent",
      userId: "user-id",
      memberId: "member-id",
      workspaceId: "workspace-id",
      conversationId: "conversation-id",
    };
    const decode = Schema.decodeUnknownEither(ReintersectAppDeveloperPrincipalSchema);

    expect(decode(principal)).toEqual(Either.right(principal));
    expect(Either.isLeft(decode({ ...principal, conversationId: "" }))).toBe(true);
  });
});
