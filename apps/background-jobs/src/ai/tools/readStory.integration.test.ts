import type { Prisma } from "@reintersect/database";
import type { StoryMarkJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { AgentConversationContextValue } from "#ai/tools/conversationContext";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import {
  ACCESS_TEST_TIMEOUT,
  CIRCLE_CHAT_ID,
  EVERYONE_PRIVATE_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CHAT_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import {
  StoryCollabDecodeError,
  StoryCollabNotConfiguredError,
  StoryCollabRejectedError,
  StoryCollabUnavailableError,
} from "#stories/collab/errors";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { ReadStoryLive } from "./readStory";

const STORY_ID = "read-story";

const CANARY = "canary-orchid-7";

const PRIVATE_GATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const READ_FAILED = "Couldn't read that story right now.";

interface StoryWorld {
  readonly publicPostId: string;
  readonly privatePostId: string;
}

interface ToolReader {
  readonly subject: typeof BRUNO_CTX;
  readonly audience: Audience;
}

const cite = (postId: string): StoryMarkJson => ({
  type: "provenance",
  attrs: { sources: [{ kind: "post", ref: postId, quote: null }] },
});

const circleAudience = (circleId: string) =>
  Audience.Circle({
    circleId,
    allowedCircleIds: [circleId],
    sourcePostId: "source-post",
    sourceReplyId: Option.none(),
  });

const pairAudience = (left: string, right: string) =>
  Audience.Pair({ memberIds: [left, right], allowedCircleIds: [], sourceMessageId: "source-dm" });

const BRUNO_ALONE: ToolReader = { subject: BRUNO_CTX, audience: Audience.Caller() };

const AUSTIN_ALONE: ToolReader = { subject: AUSTIN_CTX, audience: Audience.Caller() };

const READERS_WITHOUT_THE_CIRCLE: ReadonlyArray<ToolReader> = [
  AUSTIN_ALONE,
  { subject: BRUNO_CTX, audience: circleAudience(EVERYONE_PRIVATE_CIRCLE_ID) },
  { subject: BRUNO_CTX, audience: pairAudience(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID) },
];

const READERS_IN_THE_CIRCLE: ReadonlyArray<ToolReader> = [
  BRUNO_ALONE,
  { subject: BRUNO_CTX, audience: circleAudience(PRIVATE_CIRCLE_ID) },
  { subject: BRUNO_CTX, audience: pairAudience(BRUNO_MEMBER_ID, FABIA_MEMBER_ID) },
];

const seedStoryRow = (id: string, data: Partial<Prisma.StoryUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        createdByKind: "agent",
        title: "Launch plan",
        ...data,
      },
    }),
  );

const seedWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;

  const publicPostId = yield* seedPost({ teamId: PUBLIC_CIRCLE_ID });
  const privatePostId = yield* seedPost({ teamId: PRIVATE_CIRCLE_ID });

  yield* seedStoryRow(STORY_ID);
  yield* db.storyDoc.create({
    data: {
      storyId: STORY_ID,
      secretSalt: "salt",
      lensVersion: 1,
      schemaFingerprint: "test",
      gates: { create: [{ gate: PRIVATE_GATE }] },
    },
  });

  return { publicPostId, privatePostId } satisfies StoryWorld;
});

const storyDoc = ({ publicPostId, privatePostId }: StoryWorld) =>
  storyDocJson(
    "Launch plan",
    paragraph(null, text("Launch is Friday.", cite(publicPostId))),
    paragraph(null, text("Budget moved.", cite(privatePostId))),
    privateSection(
      { blockId: null, gate: PRIVATE_GATE },
      paragraph(null, text(`The budget note is ${CANARY}.`)),
    ),
  );

const readAs = ({ subject, audience }: ToolReader, storyId = STORY_ID) =>
  ReadStoryLive({ storyId }).pipe(
    Effect.provideService(CurrentUser, subject),
    Effect.provideService(ToolAudience, audience),
  );

type CollabReadError =
  | StoryCollabUnavailableError
  | StoryCollabNotConfiguredError
  | StoryCollabRejectedError
  | StoryCollabDecodeError;

const failingCollab = (error: CollabReadError) =>
  Layer.succeed(
    StoryCollabClient,
    StoryCollabClient.make({
      read: () => Effect.fail(error),
      write: () => Effect.die("unused"),
    }),
  );

const conversationUrl = (postId: string, teamSlug: string) =>
  getConversationPermalink({ origin: appUrl, postId, teamSlug });

describe("ReadStory", () => {
  it.effect(
    "never shows a private section to an audience where anyone can't read its circle",
    () =>
      Effect.gen(function* () {
        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: STORY_ID, doc: storyDoc(world) });

        const markdownFor = (reader: ToolReader) =>
          Effect.map(readAs(reader).pipe(Effect.provide(memory.layer)), ({ markdown }) => markdown);

        for (const reader of READERS_WITHOUT_THE_CIRCLE) {
          const markdown = yield* markdownFor(reader);

          expect(markdown).toContain("Launch is Friday.");
          expect(markdown).not.toContain(CANARY);
          expect(markdown).not.toContain(PRIVATE_GATE);
        }

        for (const reader of READERS_IN_THE_CIRCLE) {
          expect(yield* markdownFor(reader)).toContain(CANARY);
        }

        const requested = Array.filterMap(yield* memory.requests, (request) =>
          request._tag === "read" ? Option.some(request.request.gates) : Option.none(),
        );

        expect(requested).toEqual([[], [], [], [PRIVATE_GATE], [PRIVATE_GATE], [PRIVATE_GATE]]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "shows a shared agent chat only what every reader of the chat can read",
    () =>
      Effect.gen(function* () {
        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: STORY_ID, doc: storyDoc(world) });
        yield* seedStoryRow("pair-read", {
          audienceKind: "pair",
          audiencePairAId: BRUNO_MEMBER_ID,
          audiencePairBId: FABIA_MEMBER_ID,
        });

        const inChat = (conversationId: string, privateConversation: boolean) =>
          Effect.provideService(AgentConversationContext, {
            conversationId,
            memory: { privateConversation },
          } as unknown as AgentConversationContextValue);
        const markdownIn = (conversationId: string, privateConversation: boolean) =>
          Effect.map(
            readAs(BRUNO_ALONE).pipe(
              inChat(conversationId, privateConversation),
              Effect.provide(memory.layer),
            ),
            ({ markdown }) => markdown,
          );

        const everyone = yield* markdownIn(PUBLIC_CHAT_ID, false);
        const pair = yield* markdownIn(CIRCLE_CHAT_ID, false);
        const unshared = yield* markdownIn(PUBLIC_CHAT_ID, true);
        const pairStory = yield* readAs(BRUNO_ALONE, "pair-read").pipe(
          inChat(PUBLIC_CHAT_ID, false),
          Effect.provide(memory.layer),
          Effect.flip,
        );

        expect(everyone).toContain("Launch is Friday.");
        expect(everyone).not.toContain(CANARY);
        expect(pair).toContain(CANARY);
        expect(unshared).toContain(CANARY);
        expect(pairStory._tag).toBe("StoryNotAvailableError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lists cited sources with links and drops the ones the audience can't open",
    () =>
      Effect.gen(function* () {
        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: STORY_ID, doc: storyDoc(world) });

        const publicUrl = conversationUrl(world.publicPostId, PUBLIC_CIRCLE_ID);
        const privateUrl = conversationUrl(world.privatePostId, PRIVATE_CIRCLE_ID);
        const bruno = yield* readAs(BRUNO_ALONE).pipe(Effect.provide(memory.layer));
        const austin = yield* readAs(AUSTIN_ALONE).pipe(Effect.provide(memory.layer));

        expect(bruno.markdown.startsWith("# Launch plan\n\n")).toBe(true);
        expect(bruno.markdown).toContain("Launch is Friday.[1]");
        expect(bruno.markdown).toContain("Budget moved.[2]");
        expect(bruno.markdown).toContain(
          `Sources:\n[1] Conversation: ${publicUrl}\n[2] Conversation: ${privateUrl}`,
        );
        expect(austin.markdown).toContain("Launch is Friday.[1]");
        expect(austin.markdown).toContain("Budget moved.");
        expect(austin.markdown).not.toContain("Budget moved.[");
        expect(austin.markdown).toContain(`Sources:\n[1] Conversation: ${publicUrl}`);
        expect(austin.markdown).not.toContain(privateUrl);
        expect(austin.markdown).not.toContain("[2]");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect.each([
    new StoryCollabUnavailableError({ storyId: STORY_ID, reason: "ownerUnavailable" }),
    new StoryCollabNotConfiguredError({ storyId: STORY_ID }),
    new StoryCollabRejectedError({ storyId: STORY_ID, status: 409 }),
    new StoryCollabDecodeError({ storyId: STORY_ID }),
  ])(
    "turns $_tag into a short failure without ids",
    (collabError) =>
      Effect.gen(function* () {
        yield* seedWorld;

        const error = yield* readAs(BRUNO_ALONE).pipe(
          Effect.provide(failingCollab(collabError)),
          Effect.flip,
        );

        expect(error).toMatchObject({ _tag: "StoryReadUnavailableError", message: READ_FAILED });
        expect(JSON.stringify(error)).not.toContain(STORY_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "answers missing, merged, dismissed and unreadable stories the same way",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;
        yield* seedStoryRow("dismissed-story", { dismissedAt: new Date("2026-10-20T09:00:00Z") });
        yield* seedStoryRow("merged-story", { mergedIntoStoryId: STORY_ID });
        yield* seedStoryRow("circle-story", {
          audienceKind: "circle",
          audienceTeamId: PRIVATE_CIRCLE_ID,
        });
        yield* seedStoryRow("docless-story");

        const memory = yield* makeStoryCollabClientMemory;
        const failureFor = (storyId: string) =>
          readAs(AUSTIN_ALONE, storyId).pipe(Effect.provide(memory.layer), Effect.flip);

        const failures = yield* Effect.forEach(
          ["missing-story", "dismissed-story", "merged-story", "circle-story", "docless-story"],
          failureFor,
        );
        const requested = Array.map(yield* memory.requests, ({ storyId }) => storyId);

        expect(Array.dedupe(Array.map(failures, (failure) => failure._tag))).toEqual([
          "StoryNotAvailableError",
        ]);
        expect(Array.dedupe(Array.map(failures, (failure) => failure.message))).toHaveLength(1);
        expect(requested).toEqual(["docless-story"]);

        for (const failure of failures) {
          expect(JSON.stringify(failure)).not.toContain("-story");
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
