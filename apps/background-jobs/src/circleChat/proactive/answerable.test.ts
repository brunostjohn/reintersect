import type { RetrieveOptions } from "@reintersect/agent-memory";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { ProactiveContext } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { candidateCard } from "#circleChat/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { checkAnswerable } from "./answerable.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const QUESTION = "How long is the digest window?";

const DESIGN_TEAM_ID = "answerable-design-public";

const CIRCLE_SCOPE = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
};

const DESIGN_SCOPE = { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: DESIGN_TEAM_ID };

const WORKSPACE_SCOPE = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const DESIGN_MEMORY = {
  id: "memory-design",
  text: "The Design circle digests new conversations on six hour windows.",
  scope: DESIGN_SCOPE,
};

const WORKSPACE_MEMORY = {
  id: "memory-workspace",
  text: "Digests across the workspace run nightly.",
  scope: WORKSPACE_SCOPE,
};

const quietModel = Layer.succeed(
  CardTaskModel,
  new CardTaskModel({
    generate: <A, I extends Record<string, unknown>>(_request: CardModelRequest<A, I>) =>
      Effect.succeed<CardModelResponse<A>>({ value: Option.none(), costUsd: Option.none() }),
  }),
);

const recordingLayer = (calls: RetrieveOptions[]) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    Layer.succeed(AgentMemory, {
      retrieve: (options: RetrieveOptions) => {
        calls.push(options);

        return Effect.succeed(
          options.scopes.some(({ kind }) => kind === "workspace")
            ? [WORKSPACE_MEMORY]
            : [DESIGN_MEMORY],
        );
      },
    } as unknown as AgentMemory),
    AiObservabilityDisabled,
    quietModel,
  );

const seedCircles = Effect.fn("test.answerable.seedCircles")(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: [
      {
        id: DESIGN_TEAM_ID,
        name: "Design",
        slug: "design",
        emoji: "🎨",
        orgId: REINTERSECT_ORG_ID,
        visibility: "public",
      },
      {
        id: "answerable-hidden-private",
        name: "Hidden",
        slug: "hidden",
        emoji: "🔒",
        orgId: REINTERSECT_ORG_ID,
        visibility: "private",
      },
      {
        id: "answerable-sandbox-public",
        name: "Elsewhere",
        slug: "elsewhere",
        emoji: "🏝️",
        orgId: SANDBOX_ORG_ID,
        visibility: "public",
      },
    ],
  });
  yield* ensureTeamHeadMany([
    DESIGN_TEAM_ID,
    "answerable-hidden-private",
    "answerable-sandbox-public",
  ]);
  yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${DESIGN_TEAM_ID}`,
      teamId: DESIGN_TEAM_ID,
      kind: "knowledge",
      text: DESIGN_MEMORY.text,
      contentHash: "answerable-design-memory",
    },
  });
});

const seedQuestion = Effect.fn("test.answerable.seedQuestion")(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Digest windows"),
      content: textDocument("Digest windows"),
      fromChat: true,
    },
    select: { id: true },
  });
  const message = yield* db.teamMessageBoardPostComment.create({
    data: {
      id: createId(),
      teamId: ALL_HANDS_TEAM_ID,
      postId: post.id,
      authorId: BRUNO_MEMBER_ID,
      filing: "machine",
      content: textDocument(QUESTION),
    },
    select: { id: true },
  });

  return { postId: post.id, messageId: message.id };
});

interface ContextOptions {
  readonly postId: string;
  readonly messageId: string;
  readonly privacy: boolean;
}

const contextFor = ({ postId, messageId, privacy }: ContextOptions): ProactiveContext => ({
  circle: { teamId: ALL_HANDS_TEAM_ID, organizationId: REINTERSECT_ORG_ID, kind: "chat" },
  card: {
    postId,
    teamId: ALL_HANDS_TEAM_ID,
    titleText: "Digest windows",
    phase: "discussing",
    phaseChangedAtMs: 0,
    lastMessageAtMs: 0,
    revision: 1,
    decided: false,
    agreedMessageId: null,
    agreedAtMs: null,
  },
  conversation: candidateCard({
    id: postId,
    openQuestions: [{ messageId, askedBy: BRUNO_MEMBER_ID, addressedTo: [] }],
  }),
  requestKey: `answerable-${messageId}`,
  nowMs: 0,
  privacy,
});

describe("checkAnswerable", () => {
  it.effect(
    "knows what the workspace and its other public circles remember in an unconnected circle",
    () => {
      const calls: RetrieveOptions[] = [];

      return Effect.gen(function* () {
        yield* seedCircles();

        const { postId, messageId } = yield* seedQuestion();
        const check = yield* checkAnswerable({
          context: contextFor({ postId, messageId, privacy: false }),
          messageId,
        });

        expect(calls.map(({ scopes }) => scopes)).toEqual([
          [CIRCLE_SCOPE, WORKSPACE_SCOPE],
          [DESIGN_SCOPE],
        ]);
        expect(check.input).toMatchObject({
          knowledge: [
            { id: WORKSPACE_MEMORY.id, kind: "memory", text: WORKSPACE_MEMORY.text },
            { id: DESIGN_MEMORY.id, kind: "memory", text: DESIGN_MEMORY.text },
          ],
        });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(recordingLayer(calls)),
      );
    },
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps a connected circle to its own memory",
    () => {
      const calls: RetrieveOptions[] = [];

      return Effect.gen(function* () {
        yield* seedCircles();

        const { postId, messageId } = yield* seedQuestion();

        yield* checkAnswerable({
          context: contextFor({ postId, messageId, privacy: true }),
          messageId,
        });

        expect(calls).toHaveLength(1);
        expect(calls[0]?.scopes).toEqual([CIRCLE_SCOPE]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(recordingLayer(calls)),
      );
    },
    TEST_TIMEOUT,
  );
});
