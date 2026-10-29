import type { StoryEvidenceEntry } from "#stories/write/types";
import type { StoryEvidenceSourceRow } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  conversationSourceKey,
  dmWindowSourceKey,
  pairStoryGate,
  STORY_UNGATED_KEY,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Effect, HashMap, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  MEMO_SPEAKER,
  MEMO_WORDS,
  memoContent,
  seedStoryMemo,
} from "#stories/units/memoTestFixtures";
import { memoRelabelPlan } from "#stories/voice/relabelLoad";
import { relabeledKeys } from "#stories/voice/relabelPrompt";
import { loadMessageFacts } from "#stories/write/readFacts";
import { StoryPass } from "#stories/write/types";
import { gatherEvidence } from "./index.ts";

const STORY_ID = "memo-evidence-story";

const STAGED_CANARY = "staged-upload-canary";

const BASE = Date.parse("2030-05-06T09:00:00.000Z");

const at = (minutes: number) => new Date(BASE + minutes * 60_000);

const source = (
  row: Pick<StoryEvidenceSourceRow, "kind" | "sourceKey"> & Partial<StoryEvidenceSourceRow>,
): StoryEvidenceSourceRow => ({
  storyId: STORY_ID,
  state: "active",
  gateKey: STORY_UNGATED_KEY,
  postId: null,
  callId: null,
  decisionId: null,
  agentConversationId: null,
  codingSessionId: null,
  dmFirstMessageId: null,
  createdAt: new Date(0),
  stateChangedAt: null,
  ...row,
});

const refsOf = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
  Array.filterMap(entries, ({ provenance }) =>
    "ref" in provenance ? Option.some(provenance.ref) : Option.none(),
  );

const entryAt = (entries: ReadonlyArray<StoryEvidenceEntry>, ref: string) =>
  Array.findFirst(entries, ({ provenance }) => "ref" in provenance && provenance.ref === ref);

const excerptOf = (entries: ReadonlyArray<StoryEvidenceEntry>, ref: string) =>
  Option.getOrNull(Option.map(entryAt(entries, ref), ({ excerpt }) => excerpt));

const creditsOf = ({ speakers }: Pick<StoryEvidenceEntry, "speakers">) =>
  Array.map(speakers ?? [], ({ name, personId, credit }) => ({
    name,
    credit,
    person: personId !== null,
  }));

const GUESSED_SPEAKER = [{ name: MEMO_SPEAKER, credit: "probable", person: true }];

const LABELED_SPEAKER = [{ name: MEMO_SPEAKER, credit: "named", person: true }];

const PASS_CURSOR = DateTime.unsafeFromDate(at(30));

const labelVoicesLater = Effect.fn("test.stories.labelVoicesLater")(function* (memoId: string) {
  const db = yield* PrismaService;

  yield* db.voiceMemoSpeaker.updateMany({
    where: { memoId },
    data: { resolution: "labeled", labeledAt: at(60) },
  });
});

const MEMO_SUMMARY = {
  version: 1 as const,
  headline: "Pricing floor for Acme",
  gist: "The floor stays at forty.",
  topics: [],
  items: [],
};

const storeUnnamedCredit = Effect.fn("test.stories.storeUnnamedCredit")(function* (memoId: string) {
  const db = yield* PrismaService;

  const summary = { ...MEMO_SUMMARY, credits: { "0": null } };

  yield* db.voiceMemo.update({ where: { id: memoId }, data: { summary } });
});

const relabeledIn = (memoId: string, entries: ReadonlyArray<StoryEvidenceEntry>) =>
  Effect.map(memoRelabelPlan(memoId), (plan) =>
    Option.map(plan, ({ sourceRef, changes }) =>
      relabeledKeys(
        { _tag: "speakersRelabeled", sourceRef, changes },
        {
          evidence: new Map(Array.map(entries, (entry) => [entry.key, entry] as const)),
          covered: () => true,
        },
      ),
    ),
  );

const gather = (
  sources: ReadonlyArray<StoryEvidenceSourceRow>,
  since = Option.none<DateTime.Utc>(),
) =>
  gatherEvidence({
    organizationId: REINTERSECT_ORG_ID,
    storyId: STORY_ID,
    pass: StoryPass.Audience(),
    covered: () => true,
    since,
    sources,
  });

describe("story evidence reads voice memos", () => {
  it.effect(
    "quotes a ready memo's transcript with its guessed speaker marked, and skips pending memos and staged replies",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const spokenId = createId();
        const pendingId = createId();
        const stagedId = createId();
        const spokenUpload = createId();
        const pendingUpload = createId();

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: spokenId,
              postId,
              authorId: AUSTIN_MEMBER_ID,
              content: memoContent(spokenUpload),
              createdAt: at(1),
            },
            {
              id: pendingId,
              postId,
              authorId: BRUNO_MEMBER_ID,
              content: memoContent(pendingUpload),
              createdAt: at(2),
            },
            {
              id: stagedId,
              postId,
              authorId: BRUNO_MEMBER_ID,
              content: textDocument(STAGED_CANARY),
              uploadStaged: true,
              createdAt: at(3),
            },
          ],
        });
        yield* seedStoryMemo({
          fileUploadId: spokenUpload,
          status: "ready",
          senderMemberId: AUSTIN_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          commentId: spokenId,
        });
        yield* seedStoryMemo({
          fileUploadId: pendingUpload,
          status: "transcribing",
          teamId: ALL_HANDS_TEAM_ID,
          commentId: pendingId,
        });

        const entries = yield* gather([
          source({
            kind: "conversation",
            sourceKey: conversationSourceKey(postId),
            postId,
          }),
        ]);
        const excerpts = Array.join(
          Array.map(entries, ({ excerpt }) => excerpt),
          "\n",
        );

        expect(excerptOf(entries, spokenId)).toContain(
          `${MEMO_SPEAKER} (probably) (external): ${MEMO_WORDS}`,
        );
        expect(Option.map(entryAt(entries, spokenId), creditsOf)).toStrictEqual(
          Option.some(GUESSED_SPEAKER),
        );
        expect(refsOf(entries)).not.toContain(pendingId);
        expect(refsOf(entries)).not.toContain(stagedId);
        expect(excerpts).not.toContain("transcript pending");
        expect(excerpts).not.toContain(spokenUpload);
        expect(excerpts).not.toContain(STAGED_CANARY);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("quotes a DM memo's transcript and leaves a staged DM out of the window", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const askId = createId();
      const memoId = createId();
      const stagedId = createId();
      const upload = createId();

      yield* db.memberChatMessage.createMany({
        data: [
          {
            id: askId,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: textDocument("Where did Acme land on the pricing floor?"),
            createdAt: at(0),
          },
          {
            id: memoId,
            fromMemberId: AUSTIN_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            content: memoContent(upload),
            createdAt: at(4),
          },
          {
            id: stagedId,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: textDocument(STAGED_CANARY),
            uploadStaged: true,
            createdAt: at(5),
          },
        ],
      });
      yield* seedStoryMemo({
        fileUploadId: upload,
        status: "ready",
        senderMemberId: AUSTIN_MEMBER_ID,
        memberChatMessageId: memoId,
      });

      const entries = yield* gather([
        source({
          kind: "dmWindow",
          sourceKey: dmWindowSourceKey({
            memberId: BRUNO_MEMBER_ID,
            otherMemberId: AUSTIN_MEMBER_ID,
            firstMessageId: askId,
          }),
          gateKey: pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
          dmFirstMessageId: askId,
        }),
      ]);

      expect(refsOf(entries)).toStrictEqual(expect.arrayContaining([askId, memoId]));
      expect(refsOf(entries)).not.toContain(stagedId);
      expect(excerptOf(entries, memoId)).toContain(MEMO_WORDS);
      expect(excerptOf(entries, memoId)).not.toContain(upload);
      expect(Option.map(entryAt(entries, memoId), creditsOf)).toStrictEqual(
        Option.some(GUESSED_SPEAKER),
      );
      expect(Option.map(entryAt(entries, askId), creditsOf)).toStrictEqual(Option.some([]));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("credits a memo's speakers when the writer reads its message through a tool", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
      const commentId = createId();
      const upload = createId();

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          content: memoContent(upload),
          createdAt: at(1),
        },
      });
      yield* seedStoryMemo({
        fileUploadId: upload,
        status: "ready",
        senderMemberId: AUSTIN_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        commentId,
      });

      const facts = yield* loadMessageFacts({
        organizationId: REINTERSECT_ORG_ID,
        ids: [commentId],
      });

      expect(Option.map(HashMap.get(facts, commentId), creditsOf)).toStrictEqual(
        Option.some(GUESSED_SPEAKER),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("points a memo relabel at the circle and DM lines that quote the memo", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
      const commentId = createId();
      const dmId = createId();
      const circleUpload = createId();
      const dmUpload = createId();

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          content: memoContent(circleUpload),
          createdAt: at(1),
        },
      });
      yield* db.memberChatMessage.create({
        data: {
          id: dmId,
          fromMemberId: AUSTIN_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          content: memoContent(dmUpload),
          createdAt: at(2),
        },
      });

      const circleMemo = yield* seedStoryMemo({
        fileUploadId: circleUpload,
        status: "ready",
        senderMemberId: AUSTIN_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        commentId,
      });
      const dmMemo = yield* seedStoryMemo({
        fileUploadId: dmUpload,
        status: "ready",
        senderMemberId: AUSTIN_MEMBER_ID,
        memberChatMessageId: dmId,
      });

      yield* storeUnnamedCredit(circleMemo);
      yield* storeUnnamedCredit(dmMemo);

      const entries = yield* gather([
        source({
          kind: "conversation",
          sourceKey: conversationSourceKey(postId),
          postId,
        }),
        source({
          kind: "dmWindow",
          sourceKey: dmWindowSourceKey({
            memberId: BRUNO_MEMBER_ID,
            otherMemberId: AUSTIN_MEMBER_ID,
            firstMessageId: dmId,
          }),
          gateKey: pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
          dmFirstMessageId: dmId,
        }),
      ]);
      const keyAt = (ref: string) =>
        Option.getOrThrow(Option.map(entryAt(entries, ref), ({ key }) => key));

      expect(yield* relabeledIn(circleMemo, entries)).toStrictEqual(
        Option.some([keyAt(commentId)]),
      );
      expect(yield* relabeledIn(dmMemo, entries)).toStrictEqual(Option.some([keyAt(dmId)]));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "brings back a memo relabeled since the last pass with its new speakers, and leaves untouched old memos out",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const relabeledId = createId();
        const untouchedId = createId();
        const dmId = createId();
        const quietDmId = createId();
        const relabeledUpload = createId();
        const untouchedUpload = createId();
        const dmUpload = createId();
        const quietDmUpload = createId();

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: relabeledId,
              postId,
              authorId: AUSTIN_MEMBER_ID,
              content: memoContent(relabeledUpload),
              createdAt: at(1),
            },
            {
              id: untouchedId,
              postId,
              authorId: AUSTIN_MEMBER_ID,
              content: memoContent(untouchedUpload),
              createdAt: at(2),
            },
          ],
        });
        yield* db.memberChatMessage.createMany({
          data: [
            {
              id: dmId,
              fromMemberId: AUSTIN_MEMBER_ID,
              toMemberId: BRUNO_MEMBER_ID,
              content: memoContent(dmUpload),
              createdAt: at(3),
            },
            {
              id: quietDmId,
              fromMemberId: AUSTIN_MEMBER_ID,
              toMemberId: BRUNO_MEMBER_ID,
              content: memoContent(quietDmUpload),
              createdAt: at(4),
            },
          ],
        });

        yield* seedStoryMemo({
          fileUploadId: untouchedUpload,
          status: "ready",
          senderMemberId: AUSTIN_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          commentId: untouchedId,
        });
        yield* seedStoryMemo({
          fileUploadId: quietDmUpload,
          status: "ready",
          senderMemberId: AUSTIN_MEMBER_ID,
          memberChatMessageId: quietDmId,
        });

        const relabeledMemo = yield* seedStoryMemo({
          fileUploadId: relabeledUpload,
          status: "ready",
          senderMemberId: AUSTIN_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          commentId: relabeledId,
        });
        const dmMemo = yield* seedStoryMemo({
          fileUploadId: dmUpload,
          status: "ready",
          senderMemberId: AUSTIN_MEMBER_ID,
          memberChatMessageId: dmId,
        });

        yield* labelVoicesLater(relabeledMemo);
        yield* labelVoicesLater(dmMemo);

        const entries = yield* gather(
          [
            source({
              kind: "conversation",
              sourceKey: conversationSourceKey(postId),
              postId,
            }),
            source({
              kind: "dmWindow",
              sourceKey: dmWindowSourceKey({
                memberId: BRUNO_MEMBER_ID,
                otherMemberId: AUSTIN_MEMBER_ID,
                firstMessageId: dmId,
              }),
              gateKey: pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
              dmFirstMessageId: dmId,
            }),
          ],
          Option.some(PASS_CURSOR),
        );

        expect(Option.map(entryAt(entries, relabeledId), creditsOf)).toStrictEqual(
          Option.some(LABELED_SPEAKER),
        );
        expect(Option.map(entryAt(entries, dmId), creditsOf)).toStrictEqual(
          Option.some(LABELED_SPEAKER),
        );
        expect(refsOf(entries)).not.toContain(untouchedId);
        expect(refsOf(entries)).not.toContain(quietDmId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
