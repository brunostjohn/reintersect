import type { McpSession } from "#mcp/types";
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { agentRecallTokenHash } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { McpWorkspace } from "#mcp/services/workspace";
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
  prisma?: PrismaService;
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
        Layer.succeed(
          PrismaService,
          options.prisma ??
            ({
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

const RECALL_TOKEN = "reirecall_live_token";
const RECALL_MEMBER_ID = "member_recall";

interface RecallStubOptions {
  readonly expiresAt?: Date | null;
  readonly deactivated?: boolean;
  readonly banned?: boolean | null;
  readonly organizationId?: string;
}

const recallPrisma = ({
  expiresAt = new Date(Date.now() + 60_000),
  deactivated = false,
  banned = null,
  organizationId = "org_1",
}: RecallStubOptions) =>
  ({
    memberAgentConversationHarnessSession: {
      findUnique: ({ where }: { where: { recallTokenHash: string } }) =>
        Effect.succeed(
          where.recallTokenHash === agentRecallTokenHash(RECALL_TOKEN)
            ? {
                conversationId: "conversation_1",
                recallTokenMemberId: RECALL_MEMBER_ID,
                recallTokenExpiresAt: expiresAt,
                conversation: { organizationId: "org_1" },
              }
            : null,
        ),
    },
    member: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.succeed(
          where.id === RECALL_MEMBER_ID
            ? {
                id: RECALL_MEMBER_ID,
                userId: "user_2",
                organizationId,
                deactivated,
                user: { banned },
              }
            : null,
        ),
    },
  }) as unknown as PrismaService;

const resolveWithRecallToken = (token: string, prisma: PrismaService) =>
  resolveWith(makeSession(), {
    headers: { authorization: `Bearer ${token}` },
    prisma,
  });

const isUnauthorized = (outcome: unknown) =>
  HttpServerResponse.isServerResponse(outcome) && outcome.status === 401;

describe("resolvePrincipal with an agent recall token", () => {
  it.live("binds the token's member to a principal limited to recall", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(RECALL_TOKEN, recallPrisma({}));

      expect(HttpServerResponse.isServerResponse(outcome)).toBe(false);
      expect(outcome).toMatchObject({
        userId: "user_2",
        clientId: "reintersect-agent",
        clientName: "Reintersect agent",
        clientVersion: null,
        sessionId: null,
        tokenId: "conversation_1",
        scopes: "recall",
        protocolVersion: "2025-06-18",
        apiKeyAccess: "read",
        allowedTools: ["RecallForCodingSession"],
        workspace: { userId: "user_2", memberId: RECALL_MEMBER_ID, orgId: "org_1" },
      });
    }),
  );

  it.live("answers 401 once the token has expired", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(
        RECALL_TOKEN,
        recallPrisma({ expiresAt: new Date(Date.now() - 60_000) }),
      );

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );

  it.live("answers 401 for a token without an expiry", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(
        RECALL_TOKEN,
        recallPrisma({ expiresAt: null }),
      );

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );

  it.live("answers 401 for a token whose hash matches no session", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken("reirecall_unknown_token", recallPrisma({}));

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );

  it.live("answers 401 for a deactivated member", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(
        RECALL_TOKEN,
        recallPrisma({ deactivated: true }),
      );

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );

  it.live("answers 401 for a banned user", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(RECALL_TOKEN, recallPrisma({ banned: true }));

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );

  it.live("answers 401 for a member of another workspace than the conversation", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(
        RECALL_TOKEN,
        recallPrisma({ organizationId: "org_2" }),
      );

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );

  it.live("answers 401 when the session lookup fails", () =>
    Effect.gen(function* () {
      const outcome = yield* resolveWithRecallToken(RECALL_TOKEN, {
        memberAgentConversationHarnessSession: {
          findUnique: () => Effect.fail({ _tag: "PrismaConnectionError", message: "unreachable" }),
        },
      } as unknown as PrismaService);

      expect(isUnauthorized(outcome)).toBe(true);
    }),
  );
});
