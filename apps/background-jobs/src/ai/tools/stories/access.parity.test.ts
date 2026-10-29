import type { StoryParityReader } from "@reintersect/database/storyAccessParity";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  STORY_PARITY_CASES,
  STORY_PARITY_PRIVATE_CIRCLE_ID,
  STORY_PARITY_PUBLIC_CIRCLE_ID,
  STORY_PARITY_READERS,
  STORY_PARITY_SESSIONS,
  STORY_PARITY_STORIES,
  seedStoryParityWorld,
} from "@reintersect/database/storyAccessParity";
import { CurrentUser } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { readableStoriesWhere } from "./access";

interface ToolCase {
  readonly name: string;
  readonly subject: StoryParityReader;
  readonly audience: Audience;
  readonly members: ReadonlyArray<StoryParityReader>;
  readonly stories: ReadonlyArray<string>;
}

const circleAudience = (circleId: string) =>
  Audience.Circle({
    circleId,
    allowedCircleIds: [circleId],
    sourcePostId: "source-post",
    sourceReplyId: Option.none(),
  });

const pairAudience = (memberIds: readonly [string, string]) =>
  Audience.Pair({
    memberIds,
    allowedCircleIds: [STORY_PARITY_PRIVATE_CIRCLE_ID, STORY_PARITY_PUBLIC_CIRCLE_ID],
    sourceMessageId: "source-dm",
  });

const TOOL_CASES: ReadonlyArray<ToolCase> = [
  {
    name: "the private circle",
    subject: "bruno",
    audience: circleAudience(STORY_PARITY_PRIVATE_CIRCLE_ID),
    members: ["bruno", "fabia"],
    stories: ["workspace", "private-circle", "circle-shared-agent-chat"],
  },
  {
    name: "the public circle",
    subject: "bruno",
    audience: circleAudience(STORY_PARITY_PUBLIC_CIRCLE_ID),
    members: ["bruno"],
    stories: ["workspace", "public-circle", "public-circle-shared-agent-chat"],
  },
  {
    name: "Bruno and Fabia",
    subject: "bruno",
    audience: pairAudience([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]),
    members: ["bruno", "fabia"],
    stories: ["workspace", "private-circle", "circle-shared-agent-chat", "pair"],
  },
  {
    name: "Bruno and Austin",
    subject: "bruno",
    audience: pairAudience([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID]),
    members: ["bruno", "austin"],
    stories: ["workspace"],
  },
];

const PARITY_STORY_IDS = Array.map(STORY_PARITY_STORIES, ({ row }) => row.id);

const storyName = (id: string) =>
  Option.getOrElse(
    Option.map(
      Array.findFirst(STORY_PARITY_STORIES, ({ row }) => row.id === id),
      ({ name }) => name,
    ),
    () => id,
  );

interface ListedOptions {
  readonly subject: StoryParityReader;
  readonly audience: Audience;
}

const listedStories = ({ subject, audience }: ListedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const readable = yield* readableStoriesWhere;
    const rows = yield* db.story.findMany({
      where: { AND: [readable, { id: { in: PARITY_STORY_IDS } }] },
      select: { id: true },
    });

    return Array.sort(
      Array.map(rows, ({ id }) => storyName(id)),
      Order.string,
    );
  }).pipe(
    Effect.provideService(CurrentUser, STORY_PARITY_SESSIONS[subject]),
    Effect.provideService(ToolAudience, audience),
  );

const ruleReads = (story: string, reader: StoryParityReader) =>
  Array.some(
    STORY_PARITY_CASES,
    (parityCase) =>
      parityCase.story.name === story && parityCase.reader === reader && parityCase.expected.rule,
  );

describe("readableStoriesWhere parity", () => {
  it.effect(
    "lists exactly the live stories each caller can open, and today's set for the circle agent reader",
    () =>
      Effect.gen(function* () {
        yield* seedStoryParityWorld;

        yield* Effect.forEach(STORY_PARITY_READERS, (reader) =>
          Effect.map(listedStories({ subject: reader, audience: Audience.Caller() }), (listed) =>
            expect({ reader, listed }).toEqual({
              reader,
              listed: Array.sort(
                Array.filterMap(STORY_PARITY_CASES, (parityCase) =>
                  Option.liftPredicate(
                    parityCase.story.name,
                    () => parityCase.reader === reader && parityCase.expected.callerTool,
                  ),
                ),
                Order.string,
              ),
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lists a circle's or a pair's stories, and every one is open to everyone in it",
    () =>
      Effect.gen(function* () {
        yield* seedStoryParityWorld;

        yield* Effect.forEach(TOOL_CASES, ({ name, subject, audience, members, stories }) =>
          Effect.map(listedStories({ subject, audience }), (listed) => {
            const leaked = Array.filter(listed, (story) =>
              Array.some(members, (member) => !ruleReads(story, member)),
            );

            expect({ name, listed, leaked }).toEqual({
              name,
              listed: Array.sort(stories, Order.string),
              leaked: [],
            });
          }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
