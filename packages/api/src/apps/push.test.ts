import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { makeReintersectApiErrorPath } from "#errors/common";
import {
  ReintersectAppInstallAccessTokenSchema,
  ReintersectAppOAuthTokenPayloadSchema,
  ReintersectAppOAuthTokenSchema,
  ReintersectAppVersionSchema,
} from "./deploy";
import { ReintersectAppOAuthInvalidGrantError } from "./deployErrors";
import {
  ReintersectAppBlockFinalError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppInstallRevokedError,
  ReintersectAppScopeMissingError,
} from "./errors";
import { ReintersectAppBlockError, ReintersectAppMiddlewareErrorSchema } from "./errorUnions";
import {
  ReintersectAppBlockSchema,
  ReintersectAppInsertBlockPayloadSchema,
  ReintersectAppPushReferencePayloadSchema,
  ReintersectAppQueryBlocksPayloadSchema,
  ReintersectAppUpdateBlockPayloadSchema,
} from "./push";

const blockDto = {
  id: "block-id",
  appId: "app-id",
  type: "go-no-go",
  props: { service: "web" },
  state: { votes: 2 },
  version: 4,
  final: false,
  summary: "Go / no-go for web",
  circleId: "circle-id",
  conversationId: "conversation-id",
  replyId: null,
  createdAt: "2026-10-04T12:00:00.000Z",
  updatedAt: "2026-10-04T12:05:00.000Z",
};

describe("push request schemas", () => {
  it("inserts into exactly one of a conversation, a reply or a chat circle", () => {
    const decode = Schema.decodeUnknownSync(ReintersectAppInsertBlockPayloadSchema);
    const content = { type: "go-no-go", props: { service: "web" } };

    expect(decode({ ...content, conversationId: "conversation-id" })).toEqual({
      ...content,
      conversationId: "conversation-id",
    });
    expect(decode({ ...content, replyTo: "reply-id" })).toEqual({
      ...content,
      replyTo: "reply-id",
    });
    expect(decode({ ...content, circleId: "circle-id" })).toEqual({
      ...content,
      circleId: "circle-id",
    });
    expect(() => decode({ ...content, conversationId: "c", replyTo: "r" })).toThrow();
    expect(() => decode({ ...content, conversationId: "c", circleId: "k" })).toThrow();
    expect(() => decode(content)).toThrow();
    expect(() => decode({ ...content, conversationId: "c", workspaceId: "w" })).toThrow();
  });

  it("rejects excess properties on state updates, queries and reference pushes", () => {
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppUpdateBlockPayloadSchema)({
        state: {},
        expectedVersion: 2,
        force: true,
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppQueryBlocksPayloadSchema)({
        type: "go-no-go",
        stateMatch: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 },
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppQueryBlocksPayloadSchema)({
        type: "go-no-go",
        stateMatch: { nested: { deep: true } },
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppPushReferencePayloadSchema)({
        kind: "deployment",
        externalId: "dpl_1",
        version: 3,
        fields: { title: "web", colour: "red" },
      }),
    ).toThrow();
  });

  it("encodes the OAuth token exchange as a form body", () => {
    const payload = {
      grant_type: "authorization_code",
      code: "code",
      redirect_uri: "http://localhost:3000/callback",
      code_verifier: "v".repeat(43),
      client_id: "client-id",
      client_secret: "secret",
    };

    expect(Schema.decodeUnknownSync(ReintersectAppOAuthTokenPayloadSchema)(payload)).toEqual(
      payload,
    );
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppOAuthTokenPayloadSchema)({
        ...payload,
        grant_type: "client_credentials",
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppOAuthTokenPayloadSchema)({
        ...payload,
        code_verifier: "short",
      }),
    ).toThrow();
  });
});

describe("push response schemas", () => {
  it("drops additive block fields while rejecting malformed known fields", () => {
    const decoded = Schema.decodeUnknownSync(ReintersectAppBlockSchema)({
      ...blockDto,
      futureField: "ignored",
    });

    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(Object.keys(decoded)).not.toContain("futureField");
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppBlockSchema)({ ...blockDto, version: -1 }),
    ).toThrow();
  });

  it("returns install identity from the code exchange and short-lived tokens separately", () => {
    expect(
      Schema.decodeUnknownSync(ReintersectAppOAuthTokenSchema)({
        install_id: "install-id",
        workspace_id: "workspace-id",
        scope: "blocks:write references:write",
      }),
    ).toEqual({
      install_id: "install-id",
      workspace_id: "workspace-id",
      scope: "blocks:write references:write",
    });
    expect(
      Schema.decodeUnknownSync(ReintersectAppInstallAccessTokenSchema)({
        token: "reiapp_short",
        expires_at: "2026-10-04T13:00:00.000Z",
      }).expires_at,
    ).toBeInstanceOf(Date);
  });

  it("keeps version status open for newer servers", () => {
    const version = {
      id: "version-id",
      appId: "app-id",
      number: 7,
      status: "rolledBack",
      target: "production",
      manifestHash: "hash",
      bundleSha: null,
      reconsentRequired: false,
      playgroundUrl: null,
      createdAt: "2026-10-04T12:00:00.000Z",
    };

    expect(Schema.decodeUnknownSync(ReintersectAppVersionSchema)(version).status).toBe(
      "rolledBack",
    );
  });
});

describe("app errors", () => {
  it("annotates semantic leaves with HTTP statuses", () => {
    expect(HttpApiSchema.getStatusError(ReintersectAppScopeMissingError)).toBe(403);
    expect(HttpApiSchema.getStatusError(ReintersectAppInstallRevokedError)).toBe(403);
    expect(HttpApiSchema.getStatusError(ReintersectAppBlockVersionConflictError)).toBe(409);
    expect(HttpApiSchema.getStatusError(ReintersectAppBlockFinalError)).toBe(409);
    expect(HttpApiSchema.getStatusError(ReintersectAppOAuthInvalidGrantError)).toBe(400);
  });

  it("groups direct leaves in category unions and decodes unknown scopes", () => {
    expect(ReintersectAppBlockError.members).toContain(ReintersectAppBlockFinalError);
    expect(ReintersectAppMiddlewareErrorSchema.members.length).toBeGreaterThan(0);

    const decoded = Schema.decodeUnknownSync(ReintersectAppScopeMissingError)({
      _tag: "ReintersectAppScopeMissingError",
      message: "The install lacks a scope.",
      path: [],
      scope: "files:write",
    });

    expect(decoded.scope).toBe("files:write");
  });

  it("serializes OAuth errors with RFC 6749 fields", () => {
    const error = new ReintersectAppOAuthInvalidGrantError({
      message: "The authorization code is invalid.",
      path: makeReintersectApiErrorPath(),
      error: "invalid_grant",
      error_description: "The authorization code is invalid.",
    });

    expect(Schema.encodeSync(ReintersectAppOAuthInvalidGrantError)(error)).toMatchObject({
      error: "invalid_grant",
      error_description: "The authorization code is invalid.",
    });
  });
});
