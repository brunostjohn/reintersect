import type { McpSession } from "#mcp/types";
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { McpWorkspace } from "#mcp/services/index";
import { resolvePrincipal } from "#mcp/utils/resolvePrincipal";
import { BetterAuth } from "#services/index";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

interface OAuthSession {
  id: string;
  userId: string;
  clientId: string;
  scopes: string;
  accessTokenExpiresAt: Date;
}

const makeSession = (overrides: Partial<OAuthSession> = {}): OAuthSession => ({
  id: "token_1",
  userId: "user_1",
  clientId: "client_1",
  scopes: "openid profile email",
  accessTokenExpiresAt: new Date(Date.now() + 60_000),
  ...overrides,
});

const binding = { userId: "user_1", memberId: "member_1", orgId: "org_1" };

const carriedSession: McpSession = {
  token: "encoded-session-token",
  sessionId: "ses_1",
  clientName: "claude-code",
  clientVersion: "2.1.0",
  minted: false,
};

interface ApiKeyStubOptions {
  readonly access?: "read" | "readWrite";
  readonly valid?: boolean;
  readonly deactivated?: boolean;
}

interface ResolveOptions {
  headers?: Record<string, string>;
  mcpSession?: Option.Option<McpSession>;
  apiKey?: ApiKeyStubOptions;
}

const API_KEY_MEMBER_ID = "tz4a98xxat96iws9zmbrgj3a";

const resolveWith = (session: OAuthSession | null, options: ResolveOptions = {}) => {
  const { access = "read", valid = true, deactivated = false } = options.apiKey ?? {};

  return resolvePrincipal(
    () => Effect.succeed("Reintersect Connector"),
    options.mcpSession ?? Option.none(),
  ).pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(
        new Request("http://localhost/mcp", {
          method: "POST",
          headers: { "mcp-protocol-version": "2025-06-18", ...options.headers },
          body: "{}",
        }),
      ),
    ),
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(BetterAuth, {
          mcp: { getSession: () => Effect.succeed(session) },
          apiKey: {
            verify: () =>
              Effect.succeed({
                valid,
                error: valid ? null : { code: "KEY_NOT_FOUND", message: "not found" },
                key: valid
                  ? {
                      id: "key_1",
                      referenceId: "user_1",
                      metadata: { access, memberId: API_KEY_MEMBER_ID },
                    }
                  : null,
              }),
          },
        } as unknown as BetterAuth),
        Layer.succeed(McpWorkspace, {
          resolve: () => Effect.succeedSome(binding),
          set: () => Effect.die("unused"),
        } as unknown as McpWorkspace),
        Layer.succeed(PrismaService, {
          member: {
            findUnique: () =>
              Effect.succeed({
                id: API_KEY_MEMBER_ID,
                userId: "user_1",
                organizationId: "org_1",
                deactivated,
                user: { banned: false },
                organization: { subscriptions: [{ status: "active" }] },
              }),
          },
        } as unknown as PrismaService),
      ),
    ),
  );
};

describe("resolvePrincipal", () => {
  it.live("answers 401 when the request carries no MCP session", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWith(null);

      expect(HttpServerResponse.isServerResponse(outcome) && outcome.status).toBe(401);
    }),
  );

  it.live("answers 401 when the access token has expired", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWith(
        makeSession({ accessTokenExpiresAt: new Date(Date.now() - 60_000) }),
      );

      expect(HttpServerResponse.isServerResponse(outcome) && outcome.status).toBe(401);
    }),
  );

  it.live("answers 400 when the client declares an unsupported protocol version", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWith(makeSession(), {
        headers: { "mcp-protocol-version": "1999-01-01" },
      });

      expect(HttpServerResponse.isServerResponse(outcome) && outcome.status).toBe(400);
    }),
  );

  it.live("returns the principal with its bound workspace for a live session", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWith(makeSession(), {
        headers: { "user-agent": "claude-code/2.1.0 (cli)", "x-anthropic-client": "cli" },
      });

      expect(HttpServerResponse.isServerResponse(outcome)).toBe(false);
      expect(outcome).toMatchObject({
        userId: "user_1",
        clientId: "client_1",
        clientName: "Reintersect Connector",
        clientVersion: null,
        sessionId: null,
        tokenId: "token_1",
        scopes: "openid profile email",
        protocolVersion: "2025-06-18",
        clientUserAgent: "claude-code/2.1.0 (cli)",
        vendorClient: "cli",
        workspace: binding,
      });
    }),
  );

  it.live("prefers the client identity carried by the MCP session", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWith(makeSession(), {
        mcpSession: Option.some(carriedSession),
      });

      expect(outcome).toMatchObject({
        clientName: "claude-code",
        clientVersion: "2.1.0",
        sessionId: "ses_1",
      });
    }),
  );
});

const resolveWithApiKey = (token: string, apiKey: ApiKeyStubOptions = {}) =>
  resolveWith(makeSession(), {
    apiKey,
    headers: { authorization: `Bearer ${token}` },
    mcpSession: Option.some(carriedSession),
  });

describe("resolvePrincipal with an API key", () => {
  it.live("binds the key's workspace without OAuth or consent", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithApiKey("rei_live_key", { access: "readWrite" });

      expect(HttpServerResponse.isServerResponse(outcome)).toBe(false);
      expect(outcome).toMatchObject({
        userId: "user_1",
        clientId: "api-key",
        clientName: "claude-code",
        clientVersion: "2.1.0",
        sessionId: "ses_1",
        tokenId: "key_1",
        scopes: "readWrite",
        apiKeyAccess: "readWrite",
        workspace: { userId: "user_1", memberId: API_KEY_MEMBER_ID, orgId: "org_1" },
      });
    }),
  );

  it.live("answers 401 for a key Better Auth rejects", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithApiKey("rei_revoked", { valid: false });

      expect(HttpServerResponse.isServerResponse(outcome) && outcome.status).toBe(401);
    }),
  );

  it.live("answers 401 for a key whose member is deactivated", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithApiKey("rei_live_key", { deactivated: true });

      expect(HttpServerResponse.isServerResponse(outcome) && outcome.status).toBe(401);
    }),
  );
});
