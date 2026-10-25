import type { VoiceMemoTextRow } from "./voiceMemoTexts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import {
  contentVoiceMemoStructuringTexts,
  documentVoiceMemoTexts,
  voiceMemoStructuringMap,
  voiceMemoTextMap,
  voiceMemoTexts,
} from "./voiceMemoTexts";

const TEST_TIMEOUT = { timeout: 60_000 };

const voiceMemoRenderText = (row: VoiceMemoTextRow) =>
  Option.getOrThrow(HashMap.get(voiceMemoTextMap([row]), row.fileUploadId));

const voiceMemoStructuringText = (row: VoiceMemoTextRow) =>
  Option.getOrThrow(HashMap.get(voiceMemoStructuringMap([row]), row.fileUploadId));

const SUMMARY = {
  version: 1 as const,
  headline: "Pricing floor for Acme",
  gist: "The floor stays at forty. Sam agreed.",
  topics: [],
  items: [],
};

const bruno = {
  id: "person-bruno",
  kind: "member" as const,
  name: "Bruno",
  member: { user: { firstName: "Bruno", lastName: "St John" } },
  mergedInto: null,
};

const samName = { id: "person-sam", kind: "external" as const, name: "Sam Lee", member: null };

const sam = { ...samName, mergedInto: null };

type Speaker = VoiceMemoTextRow["segments"][number]["speaker"];

const speaker = (index: number, overrides: Partial<Speaker> = {}): Speaker => ({
  index,
  resolution: "auto",
  person: null,
  ...overrides,
});

const memoRow = (overrides: Partial<VoiceMemoTextRow> = {}): VoiceMemoTextRow => ({
  fileUploadId: "upload-memo",
  durationMs: 102_000,
  status: "ready",
  summary: SUMMARY,
  segments: [
    { startMs: 3000, text: "The floor is forty.", speaker: speaker(0, { person: bruno }) },
    { startMs: 41_000, text: "Fine by us.", speaker: speaker(1, { person: sam }) },
    { startMs: 64_000, text: "Who said that?", speaker: speaker(2, { resolution: "unknown" }) },
  ],
  ...overrides,
});

describe("voiceMemoRenderText", () => {
  it("renders a ready memo with its headline, gist and named lines, guesses marked", () => {
    expect(voiceMemoRenderText(memoRow())).toBe(
      [
        '[voice memo 1:42 "Pricing floor for Acme" asset:upload-memo]',
        "Summary: The floor stays at forty. Sam agreed.",
        "[0:03] Bruno St John (probably): The floor is forty.",
        "[0:41] Sam Lee (probably) (external): Fine by us.",
        "[1:04] Voice 3: Who said that?",
      ].join("\n"),
    );
  });

  it.each(["pending", "transcribing"] as const)("marks a %s memo as pending", (status) => {
    expect(voiceMemoRenderText(memoRow({ status, summary: null, segments: [] }))).toBe(
      "[voice memo 1:42 asset:upload-memo, transcript pending]",
    );
  });

  it("marks a failed memo as having no transcript", () => {
    expect(voiceMemoRenderText(memoRow({ status: "failed", summary: null, segments: [] }))).toBe(
      "[voice memo 1:42 asset:upload-memo, no transcript]",
    );
  });

  it("drops a summary that does not decode", () => {
    expect(voiceMemoRenderText(memoRow({ summary: { headline: 4 } as never }))).toMatch(
      /^\[voice memo 1:42 asset:upload-memo\]\n\[0:03\]/,
    );
  });

  it("names only voices someone resolved, following merges", () => {
    const text = voiceMemoRenderText(
      memoRow({
        summary: null,
        segments: [
          {
            startMs: 0,
            text: "Maybe Sam.",
            speaker: speaker(0, { resolution: "pending", person: sam }),
          },
          {
            startMs: 1000,
            text: "Labeled.",
            speaker: speaker(1, {
              resolution: "labeled",
              person: { ...sam, name: "Samuel", mergedInto: samName },
            }),
          },
          {
            startMs: 2000,
            text: "Confirmed.",
            speaker: speaker(2, { resolution: "confirmed", person: bruno }),
          },
          {
            startMs: 3000,
            text: "Blank.",
            speaker: speaker(3, { person: { ...sam, name: "  " } }),
          },
        ],
      }),
    );

    expect(text.split("\n").slice(1)).toEqual([
      "[0:00] Voice 1: Maybe Sam.",
      "[0:01] Sam Lee (external): Labeled.",
      "[0:02] Bruno St John: Confirmed.",
      "[0:03] Voice 4: Blank.",
    ]);
  });
});

describe("voiceMemoStructuringText", () => {
  it("leads with the headline and gist, then the transcript", () => {
    expect(voiceMemoStructuringText(memoRow())).toBe(
      [
        "Pricing floor for Acme. The floor stays at forty. Sam agreed.",
        "[0:03] Bruno St John: The floor is forty.",
        "[0:41] Sam Lee (external): Fine by us.",
        "[1:04] Voice 3: Who said that?",
      ].join("\n"),
    );
  });

  it("is empty before the memo has words", () => {
    expect(
      voiceMemoStructuringText(memoRow({ status: "pending", summary: null, segments: [] })),
    ).toBe("");
  });

  it.each(["pending", "transcribing", "failed"] as const)(
    "is empty for a %s memo even when segments are stored",
    (status) => {
      expect(voiceMemoStructuringText(memoRow({ status }))).toBe("");
    },
  );
});

describe("contentVoiceMemoStructuringTexts", () => {
  const attrs = (id: string) => ({
    id,
    durationMs: 1000,
    peaks: [],
    mimeType: "audio/webm",
    size: 10,
  });

  it("follows the order of the memos in the content and skips memos without words", () => {
    const content = {
      type: "doc",
      content: [
        voiceMemoNode(attrs("second")),
        voiceMemoNode(attrs("first")),
        voiceMemoNode(attrs("gone")),
      ],
    };
    const memos = [
      memoRow({ fileUploadId: "first", summary: null }),
      memoRow({ fileUploadId: "second", summary: SUMMARY }),
      memoRow({ fileUploadId: "silent", summary: null, segments: [] }),
    ];

    const texts = contentVoiceMemoStructuringTexts({ content, memos });

    expect(texts).toHaveLength(2);
    expect(texts[0]).toMatch(/^Pricing floor for Acme\./);
    expect(texts[1]).toMatch(/^\[0:03\] Bruno St John/);
  });
});

const seedMemo = Effect.fn("test.voiceMemoTexts.seed")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const commentId = createId();
  const fileUploadId = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      filing: "pending",
      content: { type: "doc", content: [] },
    },
  });
  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 48_000,
      memberId: BRUNO_MEMBER_ID,
      bucket: "test",
      objectUrl: `https://files.example.com/${fileUploadId}.webm`,
      status: "Uploaded",
      commentId,
      teamId: ALL_HANDS_TEAM_ID,
    },
  });

  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId,
      fileUploadId,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 64_000,
      status: "ready",
      summary: SUMMARY,
    },
    select: { id: true },
  });
  const external = yield* db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "external",
      name: "Sam Lee",
      normalizedName: "sam lee",
    },
    select: { id: true },
  });
  const known = yield* db.voiceMemoSpeaker.create({
    data: { memoId: memo.id, index: 0, personId: external.id, resolution: "confirmed" },
    select: { id: true },
  });
  const unknown = yield* db.voiceMemoSpeaker.create({
    data: { memoId: memo.id, index: 1, resolution: "unknown" },
    select: { id: true },
  });

  yield* db.voiceMemoSegment.createMany({
    data: [
      {
        memoId: memo.id,
        seq: 1,
        speakerId: unknown.id,
        startMs: 9000,
        endMs: 12_000,
        text: "Agreed.",
        wordCount: 1,
      },
      {
        memoId: memo.id,
        seq: 0,
        speakerId: known.id,
        startMs: 1000,
        endMs: 8000,
        text: "Forty it is.",
        wordCount: 3,
      },
    ],
  });

  return fileUploadId;
});

describe("voiceMemoTexts", () => {
  it.effect(
    "renders the workspace's memos by upload id and leaves foreign or unknown ids out",
    () =>
      Effect.gen(function* () {
        const ours = yield* seedMemo(REINTERSECT_ORG_ID);
        const theirs = yield* seedMemo(SANDBOX_ORG_ID);

        const texts = yield* voiceMemoTexts({
          organizationId: REINTERSECT_ORG_ID,
          fileUploadIds: [ours, ours, theirs, "missing-upload"],
        });

        expect(HashMap.size(texts)).toBe(1);
        expect(Option.getOrNull(HashMap.get(texts, ours))).toBe(
          [
            `[voice memo 1:04 "Pricing floor for Acme" asset:${ours}]`,
            "Summary: The floor stays at forty. Sam agreed.",
            "[0:01] Sam Lee (external): Forty it is.",
            "[0:09] Voice 2: Agreed.",
          ].join("\n"),
        );

        const fromDocuments = yield* documentVoiceMemoTexts({
          organizationId: REINTERSECT_ORG_ID,
          documents: [
            {
              type: "doc",
              content: [
                voiceMemoNode({
                  id: ours,
                  durationMs: 64_000,
                  peaks: [],
                  mimeType: "audio/webm",
                  size: 1,
                }),
              ],
            },
            null,
          ],
        });

        expect(HashMap.has(fromDocuments, ours)).toBe(true);
        expect(
          HashMap.size(
            yield* voiceMemoTexts({ organizationId: REINTERSECT_ORG_ID, fileUploadIds: [] }),
          ),
        ).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
