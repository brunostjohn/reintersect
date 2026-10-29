import type { StoredStoryPayload } from "@reintersect/background-jobs";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { PublicLinkMedia } from "@reintersect/effect/types";
import { StoredStoryPayloadSchema } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { StoryReadResultSchema } from "@reintersect/story-doc";
import { DateTime, Effect, Schema } from "effect";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { EMPTY_STORY_RESOURCES } from "#publicLinks/snapshot/storyMedia";

export const STORY_CANARY = "KESTREL-7";

export const STORY_AT = DateTime.unsafeMake(minutesAfterBase(2));

export type SeedStoryFields = Omit<
  Prisma.StoryUncheckedCreateInput,
  "organizationId" | "createdByKind" | "title"
>;

export const seedShareStory = Effect.fn("test.seedShareStory")(function* (
  fields: SeedStoryFields = { audienceKind: "workspace" },
) {
  const db = yield* PrismaService;

  return yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdByKind: "agent",
      title: "Mobile app",
      ...fields,
    },
  });
});

export const EMPTY_STORY_PAYLOAD: StoredStoryPayload = {
  masthead: {
    emoji: "📱",
    title: "Mobile app",
    phase: "doing",
    whereStands: null,
    people: [],
  },
  blocks: [],
  resources: EMPTY_STORY_RESOURCES,
  mastheadCites: [],
};

export interface SeedStoryLinkOptions {
  readonly storyId: string;
  readonly teamId?: string | null;
  readonly sharerId?: string;
  readonly payload?: StoredStoryPayload;
  readonly media?: ReadonlyArray<PublicLinkMedia>;
}

export const seedStoryLink = Effect.fn("test.seedStoryLink")(function* ({
  storyId,
  teamId = null,
  sharerId = FABIA_MEMBER_ID,
  payload = EMPTY_STORY_PAYLOAD,
  media = [],
}: SeedStoryLinkOptions) {
  const db = yield* PrismaService;

  const token = yield* generateShareToken;
  const encoded = yield* Schema.encode(StoredStoryPayloadSchema)(payload);
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "story",
      token,
      storyId,
      teamId,
      title: "Mobile app",
      createdById: sharerId,
      snapshotAt: minutesAfterBase(3),
      snapshot: { create: { token, payload: encoded, media: [...media] } },
    },
  });

  return { token, linkId: link.id };
});

export const storyRead = (content: ReadonlyArray<unknown>, blocks: ReadonlyArray<unknown> = []) =>
  Schema.decodeUnknownSync(StoryReadResultSchema)({
    doc: { type: "doc", content },
    blocks,
    coreSeq: 1,
  });

export const storyParagraph = (blockId: string, ...content: ReadonlyArray<unknown>) => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

export const storyText = (text: string, marks?: ReadonlyArray<unknown>) =>
  marks === undefined ? { type: "text", text } : { type: "text", text, marks };

export const storyCitation = (ref: string) => ({
  type: "provenance",
  attrs: { sources: [{ kind: "chat_message", ref, quote: "Thursday works" }] },
});

export const STORY_PERSON_ORIGIN = {
  owner: "person",
  humanAuthored: true,
  lastHumanEditAt: 1,
  lastAgentWriteId: null,
};

export const STORY_WRITER_ORIGIN = {
  owner: "writer",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: "write-1",
};

export interface StoryReadBlockOptions {
  readonly blockId: string;
  readonly region: string;
  readonly origin: unknown;
}

export const storyReadBlock = ({ blockId, region, origin }: StoryReadBlockOptions) => ({
  blockId,
  hash: `hash-${blockId}`,
  gate: null,
  origin,
  region,
});
