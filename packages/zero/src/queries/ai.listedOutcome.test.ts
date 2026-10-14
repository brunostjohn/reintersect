import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { at, brunoContext, createAllDbsLayer, runZQL, seedConversation } from "#__test__/index";
import { aiQueries } from "#queries/ai";

const seedOutcome = Effect.fn("test.seedOutcome")(function* (conversationId: string) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationCodingSandbox.create({
    data: {
      conversationId,
      vercelSandboxName: `sandbox-${conversationId}`,
      state: "Stopped",
      lastTurnAt: at(0),
      expiresAt: at(60),
      repositories: {
        create: {
          githubInstallationId: "installation-1",
          githubRepositoryId: "repository-1",
          owner: "reintersect",
          name: "reintersect",
          localPath: "/workspace/reintersect",
          defaultBranch: "main",
          baseSha: "abc123",
          branchName: "agent/billing",
          pullRequestNumber: 1712,
          pullRequestState: "open",
          pullRequestUrl: "https://github.com/reintersect/reintersect/pull/1712",
        },
      },
    },
  });

  yield* db.memberAgentConversationSummary.createMany({
    data: [
      { memberAgentConversationId: conversationId, summary: "Old summary", createdAt: at(1) },
      {
        memberAgentConversationId: conversationId,
        summary: "Opened a draft PR.",
        createdAt: at(5),
      },
      {
        memberAgentConversationId: conversationId,
        summary: "Removed summary",
        createdAt: at(6),
        deletedAt: at(7),
      },
    ],
  });
});

interface OutcomeShape {
  readonly codingSandbox?: {
    readonly repositories: ReadonlyArray<{ readonly pullRequestNumber: number | null }>;
  } | null;
  readonly summaries: ReadonlyArray<{ readonly summary: string }>;
}

const outcomeOf = (row: OutcomeShape | undefined) => ({
  pullRequests: row?.codingSandbox?.repositories.map(({ pullRequestNumber }) => pullRequestNumber),
  summaries: row?.summaries.map(({ summary }) => summary),
});

const EXPECTED_OUTCOME = { pullRequests: [1712], summaries: ["Opened a draft PR."] };
const EMPTY_OUTCOME = { pullRequests: undefined, summaries: [] };

describe("listed agent conversations", () => {
  it.effect(
    "carry the pull request and the latest live summary on every list query",
    () =>
      Effect.gen(function* () {
        const withOutcome = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
        });
        const bare = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(10) });

        yield* seedOutcome(withOutcome);

        const page = yield* runZQL(
          aiQueries.conversations.fn({
            args: { limit: 50, start: null, dir: "backward" },
            ctx: brunoContext,
          }),
        );
        const listed = yield* runZQL(
          aiQueries.listedConversation.fn({ args: { id: withOutcome }, ctx: brunoContext }),
        );
        const byIds = yield* runZQL(
          aiQueries.conversationsByIds.fn({
            args: { ids: [withOutcome, bare] },
            ctx: brunoContext,
          }),
        );

        expect(outcomeOf(page.find(({ id }) => id === withOutcome))).toStrictEqual(
          EXPECTED_OUTCOME,
        );
        expect(outcomeOf(page.find(({ id }) => id === bare))).toStrictEqual(EMPTY_OUTCOME);
        expect(outcomeOf(listed)).toStrictEqual(EXPECTED_OUTCOME);
        expect(outcomeOf(byIds.find(({ id }) => id === withOutcome))).toStrictEqual(
          EXPECTED_OUTCOME,
        );
        expect(outcomeOf(byIds.find(({ id }) => id === bare))).toStrictEqual(EMPTY_OUTCOME);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
