import type { EvidenceSource } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { conversationSourceKey, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, Option, String } from "effect";
import { seedDecision } from "#circleChat/proactive/detectFixtures";
import { loadDecisionEvidence } from "./decisions.ts";

const conversation = (postId: string): EvidenceSource => ({
  storyId: "decisions-story",
  state: "active",
  kind: "conversation",
  sourceKey: conversationSourceKey(postId),
  gateKey: STORY_UNGATED_KEY,
  postId,
  callId: null,
  decisionId: null,
  agentConversationId: null,
  codingSessionId: null,
  dmFirstMessageId: null,
  createdAt: new Date(0),
  stateChangedAt: null,
  gate: null,
});

interface DecidedOptions {
  readonly postId: string;
  readonly id: string;
  readonly at: string;
}

const decided = ({ postId, id, at }: DecidedOptions) =>
  seedDecision({ id, postId, title: "Ship", summary: "Ship Friday.", at: new Date(at) });

describe("loadDecisionEvidence", () => {
  it.effect("keeps superseded Decisions as history but never cites a removed one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const keptPostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
      const clearedPostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });

      yield* decided({ postId: keptPostId, id: "evidence-superseded", at: "2026-10-01T09:00Z" });
      yield* decided({ postId: keptPostId, id: "evidence-current", at: "2026-10-02T09:00Z" });
      yield* decided({ postId: clearedPostId, id: "evidence-earlier", at: "2026-10-01T09:00Z" });
      yield* decided({ postId: clearedPostId, id: "evidence-removed", at: "2026-10-02T09:00Z" });
      yield* db.teamMessageBoardPost.update({
        where: { id: clearedPostId },
        data: { currentDecisionId: null },
      });

      const { drafts } = yield* loadDecisionEvidence({
        organizationId: REINTERSECT_ORG_ID,
        sources: [conversation(keptPostId), conversation(clearedPostId)],
        since: Option.none(),
      });

      expect(
        Array.sort(
          Array.map(drafts, ({ provenance }) => provenance.ref),
          String.Order,
        ),
      ).toStrictEqual(["evidence-current", "evidence-earlier", "evidence-superseded"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
