import type { McpSession } from "#mcp/types";
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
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

interface ResolveOptions {
  headers?: Record<string, string>;
  mcpSession?: Option.Option<McpSession>;
}

const resolveWith = (session: OAuthSession | null, options: ResolveOptions = {}) =>
  resolvePrincipal(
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
        } as unknown as BetterAuth),
        Layer.succeed(McpWorkspace, {
          resolve: () => Effect.succeedSome(binding),
          set: () => Effect.die("unused"),
        } as unknown as McpWorkspace),
      ),
    ),
  );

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
