import type { StoredStoryPayload } from "#publicLinks/storyPayload";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { generateShareToken } from "@reintersect/effect/calls";
import { StoryReadResultSchema } from "@reintersect/story-doc";
import { Array, Effect, Option, Schema } from "effect";
import { StoredStoryPayloadSchema } from "#publicLinks/storyPayload";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";

const SHARED_AT = new Date("2026-10-20T09:00:00.000Z");

const EMPTY_RESOURCES: StoredStoryPayload["resources"] = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

export const HIDDEN_BLOCK = { type: "hiddenBlock", attrs: { id: "b".repeat(22) } };

export const linkText = (value: string) => ({ type: "text", text: value });

export const linkParagraph = (blockId: string, ...content: ReadonlyArray<unknown>) => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

export const linkProse = (id: string, node: unknown) =>
  ({
    _tag: "prose",
    id,
    region: "body",
    machine: false,
    content: { type: "doc", content: [node] },
  }) as const;

export const sharedPayload = (blocks: StoredStoryPayload["blocks"]): StoredStoryPayload => ({
  masthead: { emoji: null, title: "Launch", phase: "doing", whereStands: null, people: [] },
  blocks,
  resources: EMPTY_RESOURCES,
  mastheadCites: [],
});

export const ungatedRead = (...content: ReadonlyArray<unknown>) =>
  Schema.decodeUnknownSync(StoryReadResultSchema)({
    doc: { type: "doc", content },
    blocks: [],
    coreSeq: 1,
  });

export interface SeedStoryPublicLinkOptions {
  readonly storyId: string;
  readonly payload: StoredStoryPayload;
  readonly teamId?: string | null;
}

export const seedStoryPublicLink = Effect.fn("test.publicLinks.seedStoryLink")(function* ({
  storyId,
  payload,
  teamId = null,
}: SeedStoryPublicLinkOptions) {
  const db = yield* PrismaService;

  const token = yield* generateShareToken;
  const json = yield* Schema.encode(Schema.parseJson(StoredStoryPayloadSchema))(payload);
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "story",
      token,
      storyId,
      teamId,
      title: "Launch",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: SHARED_AT,
      snapshot: { create: { token, payload: JSON.parse(json), media: [] } },
    },
  });

  return { linkId: link.id, token };
});

export const seedSharedStory = Effect.fn("test.publicLinks.seedSharedStory")(function* (
  payload: StoredStoryPayload,
) {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdByKind: "agent",
      title: "Launch",
      audienceKind: "workspace",
    },
  });
  const link = yield* seedStoryPublicLink({ storyId: story.id, payload });

  return { storyId: story.id, ...link };
});

export const revalidatedLinks = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (scheduled) =>
    Array.filterMap(scheduled, (job) =>
      job.jobId === "revalidate-public-links" ? Option.some(job.payload.links) : Option.none(),
    ),
  ),
);
