import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  at,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { agentToolApprovalQueries, mcpConnectionQueries, mcpConnectorQueries } from "#queries/mcp";

const seedConnector = Effect.fn("test.seedMcpConnector")(function* (name: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.mcpConnector.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      slug: `connector-${id}`,
      name,
      url: "https://mcp.example.com/mcp",
      resource: "https://mcp.example.com/mcp",
      registrationMode: "Cimd",
    },
  });

  return id;
});

const seedApproval = Effect.fn("test.seedAgentToolApproval")(function* (conversationId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.agentToolApproval.create({
    data: {
      id,
      conversationId,
      toolCallId: createId(),
      memberId: BRUNO_MEMBER_ID,
      toolName: "deploy",
      argumentsDigest: "digest",
      expiresAt: at(15),
    },
  });

  return id;
});

describe("mcpConnectors.workspace and mcpConnections.mine", () => {
  it.effect(
    "shows the workspace's connectors to members and each member only their own connections",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const zeta = yield* seedConnector("Zeta");
        const alpha = yield* seedConnector("Alpha");
        const fabiaConnection = createId();

        yield* db.mcpConnection.createMany({
          data: [
            { id: fabiaConnection, connectorId: alpha, memberId: FABIA_MEMBER_ID },
            { id: createId(), connectorId: zeta, memberId: AUSTIN_MEMBER_ID },
          ],
        });

        const connectors = yield* runZQL(
          mcpConnectorQueries.workspace.fn({ args: {}, ctx: FABIA_CTX }),
        );
        const connections = yield* runZQL(
          mcpConnectionQueries.mine.fn({ args: {}, ctx: FABIA_CTX }),
        );

        expect(connectors.map(({ id }) => id)).toStrictEqual([alpha, zeta]);
        expect(connections.map(({ id }) => id)).toStrictEqual([fabiaConnection]);
        expect(connections[0]?.connector?.name).toBe("Alpha");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("agentToolApprovals.forConversation", () => {
  it.effect(
    "returns approvals to people who can read the conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const approvalId = yield* seedApproval(conversationId);

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        const approvalsFor = (ctx: typeof BRUNO_CTX) =>
          runZQL(agentToolApprovalQueries.forConversation.fn({ args: { conversationId }, ctx }));

        expect((yield* approvalsFor(BRUNO_CTX)).map(({ id }) => id)).toStrictEqual([approvalId]);
        expect((yield* approvalsFor(FABIA_CTX)).map(({ id }) => id)).toStrictEqual([approvalId]);
        expect(yield* approvalsFor(AUSTIN_CTX)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
