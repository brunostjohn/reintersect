import type { StoredStoryPayload } from "@reintersect/background-jobs";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { Array, Effect } from "effect";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { seedChatMessage } from "#publicLinks/snapshot/chatTestFixtures";
import { readPublicLink } from "./read";
import { EMPTY_STORY_PAYLOAD, STORY_AT, seedShareStory, seedStoryLink } from "./storyLinkFixtures";
import { createPublicLinksTestLayer } from "./testFixtures";

const AUTHOR = {
  id: BRUNO_MEMBER_ID,
  name: "Bruno",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
} as const;

const text = (words: string, marks: ReadonlyArray<unknown> = []) =>
  marks.length === 0 ? { type: "text", text: words } : { type: "text", text: words, marks };

const paragraph = (...content: ReadonlyArray<unknown>) => ({ type: "paragraph", content });

const doc = (...content: ReadonlyArray<unknown>) => ({ type: "doc", content });

const prose = (id: string, machine: boolean, content: ReadonlyArray<unknown>) =>
  ({ _tag: "prose", id, region: "body", machine, content: doc(...content) }) as const;

const cite = (key: string, machine: boolean) => ({
  type: "storyCite",
  attrs: { keys: [key], machine, deletable: false },
});

interface StoryPayloadOptions {
  readonly quotedId: string;
  readonly keptId: string;
}

const storyPayload = ({ quotedId, keptId }: StoryPayloadOptions): StoredStoryPayload => {
  const quoted = `chatMessage:${quotedId}`;

  return {
    ...EMPTY_STORY_PAYLOAD,
    masthead: { ...EMPTY_STORY_PAYLOAD.masthead, whereStands: "The beta ships on Thursday." },
    blocks: [
      prose("person-quote", false, [
        paragraph(text("I asked the room.")),
        {
          type: "storyQuote",
          attrs: { kind: "message", author: null, place: null, at: null, keys: [quoted] },
          content: [paragraph(text("Thursday works"))],
        },
      ]),
      prose("machine-cite", true, [paragraph(text("Thursday was agreed.", [cite(quoted, true)]))]),
      prose("person-cite", false, [paragraph(text("I said Thursday.", [cite(quoted, false)]))]),
      {
        _tag: "messageRun",
        id: "run",
        region: "body",
        circle: { name: "Launch partners", emoji: "🤝" },
        messages: Array.map([quotedId, keptId], (id) => ({
          id,
          author: AUTHOR,
          createdAt: STORY_AT,
          content: doc(paragraph(text(id))),
          fileIds: [],
        })),
      },
    ],
    mastheadCites: [{ kind: "chatMessage", id: keptId }],
  };
};

const seedCircleStoryLink = Effect.gen(function* () {
  const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
  const quotedId = yield* seedChatMessage({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(0),
    text: "Thursday works",
  });
  const keptId = yield* seedChatMessage({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(1),
    text: "Booked the room",
  });
  const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
  const { token } = yield* seedStoryLink({
    storyId: story.id,
    teamId,
    payload: storyPayload({ quotedId, keptId }),
  });

  return { token, teamId, quotedId, keptId };
});

const storyOf = Effect.fn("test.storyOf")(function* (token: string) {
  const link = yield* readPublicLink(token);

  return link.kind === "story" ? link.payload : undefined;
});

describe("readPublicLink for stories", () => {
  it.scoped(
    "shows every block while the messages it quotes, runs and cites are still there",
    Effect.fn(function* () {
      const { token } = yield* seedCircleStoryLink;
      const story = yield* storyOf(token);

      expect(Array.map(story?.blocks ?? [], ({ id }) => id)).toStrictEqual([
        "person-quote",
        "machine-cite",
        "person-cite",
        "run",
      ]);
      expect(story?.masthead.whereStands).toBe("The beta ships on Thursday.");
      expect(story === undefined ? [] : Object.keys(story)).toStrictEqual([
        "masthead",
        "blocks",
        "resources",
      ]);
      expect(JSON.stringify(story)).not.toContain("storyCite");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "drops a deleted message's quote, run row and machine sentence, keeping a person's words",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, quotedId, keptId } = yield* seedCircleStoryLink;

      yield* db.teamMessageBoardPostComment.delete({ where: { id: quotedId } });

      const story = yield* storyOf(token);
      const blockOf = (id: string) =>
        Array.findFirst(story?.blocks ?? [], (block) => block.id === id);

      expect(Array.map(story?.blocks ?? [], ({ id }) => id)).toStrictEqual([
        "person-quote",
        "person-cite",
        "run",
      ]);
      expect(blockOf("person-quote")).toMatchObject({
        value: { content: { content: [{ content: [{ text: "I asked the room." }] }] } },
      });
      expect(JSON.stringify(story)).not.toContain("Thursday works");
      expect(blockOf("run")).toMatchObject({ value: { messages: [{ id: keptId }] } });
      expect(story?.masthead.whereStands).toBe("The beta ships on Thursday.");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "drops a message that moved to a circle the story doesn't cover, and the line citing it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, quotedId, keptId } = yield* seedCircleStoryLink;
      const elsewhere = yield* seedInternalCircle([{ memberId: BRUNO_MEMBER_ID, role: "owner" }]);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: keptId },
        data: { teamId: elsewhere },
      });

      const story = yield* storyOf(token);
      const run = Array.findFirst(story?.blocks ?? [], ({ id }) => id === "run");

      expect(run).toMatchObject({ value: { messages: [{ id: quotedId }] } });
      expect(story?.masthead.whereStands).toBeNull();
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "drops what a public circle with any Connect peer said, even once the peer disconnected",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* db.team.update({ where: { id: teamId }, data: { visibility: "public" } });

      const quotedId = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(0),
        text: "Thursday works",
      });
      const keptId = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Booked the room",
      });
      const story = yield* seedShareStory();
      const { token } = yield* seedStoryLink({
        storyId: story.id,
        payload: storyPayload({ quotedId, keptId }),
      });
      const before = yield* storyOf(token);

      yield* db.teamConnection.create({
        data: {
          status: "active",
          secret: { create: { linkNonce: createId() } },
          peers: {
            create: {
              kind: "reintersect",
              role: "host",
              status: "disconnected",
              teamId,
              organizationId: REINTERSECT_ORG_ID,
              displayName: "Reintersect",
            },
          },
        },
      });

      const after = yield* storyOf(token);

      expect(Array.map(before?.blocks ?? [], ({ id }) => id)).toContain("run");
      expect(Array.map(after?.blocks ?? [], ({ id }) => id)).toStrictEqual([
        "person-quote",
        "person-cite",
      ]);
      expect(after?.masthead.whereStands).toBeNull();
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
