import type { McpPrincipal, McpSession } from "#mcp/types";
import { PrismaService } from "@reintersect/database";
import { agentRecallTokenHash } from "@reintersect/effect/utils";
import { Clock, Effect, Option, pipe, Redacted } from "effect";

export const AGENT_RECALL_CLIENT_ID = "reintersect-agent";
const AGENT_RECALL_CLIENT_NAME = "Reintersect agent";
const AGENT_RECALL_SCOPES = "recall";
export const AGENT_RECALL_ALLOWED_TOOLS: ReadonlyArray<string> = ["RecallForCodingSession"];

interface RecallTokenPrincipalOptions {
  readonly client: McpSession | null;
  readonly clientUserAgent: string | null;
  readonly protocolVersion: string | null;
  readonly token: Redacted.Redacted<string>;
  readonly vendorClient: string | null;
}

export const recallTokenPrincipal = Effect.fn("mcp.resolvePrincipal.recallToken")(function* ({
  client,
  clientUserAgent,
  protocolVersion,
  token,
  vendorClient,
}: RecallTokenPrincipalOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const grant = yield* db.memberAgentConversationHarnessSession
    .findUnique({
      where: { recallTokenHash: agentRecallTokenHash(Redacted.value(token)) },
      select: {
        conversationId: true,
        recallTokenMemberId: true,
        recallTokenExpiresAt: true,
        conversation: { select: { organizationId: true } },
      },
    })
    .pipe(
      Effect.andThen((row) =>
        pipe(
          Option.fromNullable(row),
          Option.filter(
            ({ recallTokenExpiresAt }) =>
              recallTokenExpiresAt !== null && recallTokenExpiresAt.getTime() > now,
          ),
        ),
      ),
    );

  const memberId = yield* Option.fromNullable(grant.recallTokenMemberId);
  const member = yield* db.member
    .findUnique({
      where: { id: memberId },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        deactivated: true,
        user: { select: { banned: true } },
      },
    })
    .pipe(
      Effect.andThen((row) =>
        pipe(
          Option.fromNullable(row),
          Option.filter(
            ({ deactivated, organizationId, user }) =>
              !deactivated &&
              user.banned !== true &&
              organizationId === grant.conversation.organizationId,
          ),
        ),
      ),
    );

  yield* Effect.annotateCurrentSpan("mcp.client.id", AGENT_RECALL_CLIENT_ID);
  yield* Effect.annotateCurrentSpan("user.id", member.userId);

  return {
    userId: member.userId,
    clientId: AGENT_RECALL_CLIENT_ID,
    clientName: client?.clientName ?? AGENT_RECALL_CLIENT_NAME,
    clientVersion: client?.clientVersion ?? null,
    sessionId: client?.sessionId ?? null,
    tokenId: grant.conversationId,
    scopes: AGENT_RECALL_SCOPES,
    protocolVersion,
    clientUserAgent,
    vendorClient,
    workspace: {
      userId: member.userId,
      memberId: member.id,
      orgId: member.organizationId,
    },
    apiKeyAccess: "read",
    allowedTools: AGENT_RECALL_ALLOWED_TOOLS,
  } satisfies McpPrincipal;
});
