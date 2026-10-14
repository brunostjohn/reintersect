import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
} from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { bindPostLinks, loadPostLinkSource } from "#memory/postLinks";

const POST_ID = "scoped-links-machine-post";

const OTHER_POST_ID = "scoped-links-other-post";

const BRUNO_ONLY_POST_ID = "scoped-links-bruno-only";

const MESSAGE_ID = "scoped-links-message";

const testLayer = createAllDbsLayer({ seed: true });

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const linkTo = (postId: string, teamSlug: string): JSONContent => {
  const href = getConversationPermalink({ origin: appUrl, postId, teamSlug });

  return {
    type: "paragraph",
    content: [{ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }],
  };
};

interface SeedPostOptions {
  readonly id: string;
  readonly teamId: string;
  readonly authorId: string;
  readonly content: JSONContent;
}

const seedPost = Effect.fn("test.seedPost")(function* ({
  id,
  teamId,
  authorId,
  content,
}: SeedPostOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: { id, teamId, authorId, title: doc(paragraph("Digest window")), content },
  });
});

const seedMachineConversation = Effect.fn("test.seedMachineConversation")(function* (
  id: string,
  content: JSONContent = doc(paragraph("Filed")),
) {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* seedPost({ id, teamId: ALL_HANDS_TEAM_ID, authorId: CIRCLE_AGENT_ACTOR_ID, content });
});

interface SeedMessageOptions {
  readonly id: string;
  readonly postId: string;
  readonly authorId: string;
  readonly content: JSONContent;
}

const seedMessage = Effect.fn("test.seedMessage")(function* ({
  id,
  postId,
  authorId,
  content,
}: SeedMessageOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: { id, postId, teamId: ALL_HANDS_TEAM_ID, authorId, content },
  });
});

const bind = Effect.fn("test.bind")(function* (postId: string) {
  const source = yield* loadPostLinkSource(postId);

  yield* bindPostLinks(Option.getOrThrow(source));
});

const linkedFrom = Effect.fn("test.linkedFrom")(function* (postId: string) {
  const db = yield* PrismaService;

  const links = yield* db.postLink.findMany({
    where: { fromPostId: postId, kind: "mention" },
    select: { toPostId: true },
    orderBy: { toPostId: "asc" },
  });

  return links.map(({ toPostId }) => toPostId);
});

describe("bindPostLinks in a machine-authored conversation", () => {
  it.effect(
    "links the conversations its circle and the people writing in it can open",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          id: BRUNO_ONLY_POST_ID,
          teamId: BRUNO_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          content: doc(paragraph("Notes only Bruno can open")),
        });
        yield* seedMachineConversation(
          POST_ID,
          doc(linkTo(ALL_HANDS_LAUNCH_RETRO_POST_ID, "all-hands")),
        );
        yield* seedMessage({
          id: MESSAGE_ID,
          postId: POST_ID,
          authorId: BRUNO_MEMBER_ID,
          content: doc(linkTo(BRUNO_ONLY_POST_ID, "bruno-only")),
        });

        yield* bind(POST_ID);

        expect(yield* linkedFrom(POST_ID)).toEqual([
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
          BRUNO_ONLY_POST_ID,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never links a private circle that no reader writing in it can open",
    () =>
      Effect.gen(function* () {
        yield* seedMachineConversation(
          POST_ID,
          doc(linkTo(FABIA_ONLY_MENTION_VISUAL_POST_ID, "fabia-only")),
        );
        yield* seedMessage({
          id: MESSAGE_ID,
          postId: POST_ID,
          authorId: BRUNO_MEMBER_ID,
          content: doc(linkTo(FABIA_ONLY_MENTION_VISUAL_POST_ID, "fabia-only")),
        });

        yield* bind(POST_ID);

        expect(yield* linkedFrom(POST_ID)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links a private circle through a writer who reads both, and drops it once they leave",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMachineConversation(POST_ID);
        yield* seedMessage({
          id: MESSAGE_ID,
          postId: POST_ID,
          authorId: FABIA_MEMBER_ID,
          content: doc(linkTo(FABIA_ONLY_MENTION_VISUAL_POST_ID, "fabia-only")),
        });
        yield* bind(POST_ID);

        expect(yield* linkedFrom(POST_ID)).toEqual([FABIA_ONLY_MENTION_VISUAL_POST_ID]);

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
          data: { disabled: true },
        });
        yield* bind(POST_ID);

        expect(yield* linkedFrom(POST_ID)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "moves the link with a message filed into another conversation once both rebind",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMachineConversation(POST_ID);
        yield* seedMachineConversation(OTHER_POST_ID);
        yield* seedMessage({
          id: MESSAGE_ID,
          postId: POST_ID,
          authorId: BRUNO_MEMBER_ID,
          content: doc(linkTo(ALL_HANDS_LAUNCH_RETRO_POST_ID, "all-hands")),
        });
        yield* bind(POST_ID);
        yield* db.teamMessageBoardPostComment.update({
          where: { id: MESSAGE_ID },
          data: { postId: OTHER_POST_ID },
        });

        yield* bind(OTHER_POST_ID);
        yield* bind(POST_ID);
        yield* bind(POST_ID);

        expect(yield* linkedFrom(POST_ID)).toEqual([]);
        expect(yield* linkedFrom(OTHER_POST_ID)).toEqual([ALL_HANDS_LAUNCH_RETRO_POST_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
