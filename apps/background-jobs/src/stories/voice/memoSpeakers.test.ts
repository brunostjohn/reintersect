import type { MemoMessageSpeakersOptions } from "./memoSpeakers.ts";
import type { StoryEvidenceSpeaker } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, Option } from "effect";
import { memoMessageSpeakers, STORY_MEMO_SELECT } from "./memoSpeakers.ts";
import {
  LABELED_AT,
  MEMO_UPLOAD_ID,
  memoMessageContent,
  memoPerson,
  memoSegment,
  memoSpeakerRow,
  storyMemoRow,
} from "./testFixtures.ts";

const view = ({ name, personId, credit, labeledAt }: StoryEvidenceSpeaker) => ({
  name,
  personId,
  credit,
  labeledAt: Option.getOrNull(Option.map(labeledAt, DateTime.toEpochMillis)),
});

const speakersOf = (options: MemoMessageSpeakersOptions) =>
  Array.map(memoMessageSpeakers(options), view);

const GUESSED_SAM = memoSpeakerRow({
  index: 0,
  resolution: "auto",
  person: memoPerson("person_sam", "Sam Lee"),
});

const LABELED_KAI = memoSpeakerRow({
  index: 1,
  resolution: "labeled",
  person: memoPerson("person_kai", "Kai Ng"),
  labeledAt: LABELED_AT,
});

const UNNAMED = memoSpeakerRow({ index: 2, resolution: "unknown" });

const SPOKEN = storyMemoRow({
  segments: [
    memoSegment(GUESSED_SAM),
    memoSegment(LABELED_KAI, "Agreed."),
    memoSegment(UNNAMED, "Ship it."),
    memoSegment(GUESSED_SAM, "Thursday, then."),
  ],
});

const HELD = memoMessageContent(MEMO_UPLOAD_ID);

describe("memoMessageSpeakers", () => {
  it("credits a guessed memo voice as probable, a labeled one by name and an unnamed one as Voice N", () => {
    expect(speakersOf({ content: HELD, memos: [SPOKEN] })).toStrictEqual([
      { name: "Sam Lee", personId: "person_sam", credit: "probable", labeledAt: null },
      {
        name: "Kai Ng",
        personId: "person_kai",
        credit: "named",
        labeledAt: LABELED_AT.getTime(),
      },
      { name: "Voice 3", personId: null, credit: "unknown", labeledAt: null },
    ]);
  });

  it("names a confirmed voice and never credits a person nobody resolved", () => {
    const memo = storyMemoRow({
      segments: [
        memoSegment(
          memoSpeakerRow({ resolution: "confirmed", person: memoPerson("person_ana", "Ana Ruiz") }),
        ),
        memoSegment(
          memoSpeakerRow({
            index: 1,
            resolution: "pending",
            person: memoPerson("person_kai", "Kai Ng"),
          }),
        ),
      ],
    });

    expect(speakersOf({ content: HELD, memos: [memo] })).toStrictEqual([
      { name: "Ana Ruiz", personId: "person_ana", credit: "named", labeledAt: null },
      { name: "Voice 2", personId: null, credit: "unknown", labeledAt: null },
    ]);
  });

  it("credits the person a guessed voice was merged into", () => {
    const merged = memoSpeakerRow({
      resolution: "auto",
      person: {
        ...memoPerson("person_sam_old", "Sam"),
        mergedInto: { id: "person_sam", kind: "member", name: "Sam Lee", member: null },
      },
    });

    expect(
      speakersOf({ content: HELD, memos: [storyMemoRow({ segments: [memoSegment(merged)] })] }),
    ).toStrictEqual([
      { name: "Sam Lee", personId: "person_sam", credit: "probable", labeledAt: null },
    ]);
  });

  it("credits only the ready memos the message holds", () => {
    const elsewhere = storyMemoRow({ ...SPOKEN, fileUploadId: "upload_elsewhere" });

    expect(speakersOf({ content: HELD, memos: [elsewhere] })).toStrictEqual([]);
    expect(
      speakersOf({ content: HELD, memos: [storyMemoRow({ ...SPOKEN, status: "transcribing" })] }),
    ).toStrictEqual([]);
    expect(speakersOf({ content: null, memos: [SPOKEN] })).toStrictEqual([]);
    expect(
      Array.map(
        memoMessageSpeakers({
          content: memoMessageContent(MEMO_UPLOAD_ID, "upload_elsewhere"),
          memos: [SPOKEN, elsewhere],
        }),
        ({ name }) => name,
      ),
    ).toStrictEqual(["Sam Lee", "Kai Ng", "Voice 3"]);
  });
});

describe("STORY_MEMO_SELECT", () => {
  it("never reads voiceprints, voice clips or embeddings", () => {
    const shape = JSON.stringify(STORY_MEMO_SELECT).toLowerCase();

    expect(shape).not.toContain("voiceprint");
    expect(shape).not.toContain("clip");
    expect(shape).not.toContain("embedding");
    expect(shape).toContain("labeledat");
  });
});
