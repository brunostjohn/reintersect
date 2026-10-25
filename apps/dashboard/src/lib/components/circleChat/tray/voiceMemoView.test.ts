import type { VoiceMemoSource, VoiceMemoSpeakerSource } from "./types";
import { describe, expect, it } from "vitest";
import {
  memoTopicPostIds,
  PENDING_MEMO_VIEW,
  VOICE_DO_IT_PAD_MS,
  voiceMemoView,
} from "./voiceMemoView";

const SENDER = "member-bruno";

const bruno: VoiceMemoSpeakerSource = {
  id: "speaker-0",
  index: 0,
  personId: "person-bruno",
  resolution: "confirmed",
  person: {
    id: "person-bruno",
    name: "Bruno St John",
    kind: "member",
    memberId: SENDER,
    member: { user: { name: "Bruno St John", image: "avatars/bruno.png" } },
  },
};

const sam: VoiceMemoSpeakerSource = {
  id: "speaker-1",
  index: 1,
  personId: "person-sam",
  resolution: "pending",
  person: { id: "person-sam", name: "Sam Lee", kind: "external", memberId: null },
};

const unknown: VoiceMemoSpeakerSource = {
  id: "speaker-2",
  index: 2,
  personId: null,
  resolution: "unknown",
  person: null,
};

const SUMMARY = {
  version: 1,
  headline: "Pricing floor for Acme",
  gist: "Bruno wants a floor before the renewal call.",
  topics: [],
  items: [
    {
      kind: "action",
      text: "Send Sam the revised quote",
      speaker: 0,
      owner: 0,
      addressee: null,
      segmentSeq: 1,
    },
    {
      kind: "ask",
      text: "Can legal review the terms?",
      speaker: 0,
      owner: null,
      addressee: 1,
      segmentSeq: 2,
    },
    {
      kind: "note",
      text: "Acme renews in March",
      speaker: 1,
      owner: null,
      addressee: null,
      segmentSeq: 2,
    },
  ],
};

const memo = (overrides: Partial<VoiceMemoSource> = {}): VoiceMemoSource => ({
  id: "memo-1",
  fileUploadId: "upload-1",
  senderMemberId: SENDER,
  durationMs: 90_000,
  status: "ready",
  summary: SUMMARY,
  speakers: [bruno, sam, unknown],
  segments: [
    {
      id: "s2",
      seq: 2,
      speakerId: "speaker-1",
      startMs: 40_000,
      endMs: 52_000,
      text: "Legal first.",
    },
    {
      id: "s1",
      seq: 1,
      speakerId: "speaker-0",
      startMs: 5000,
      endMs: 12_000,
      text: "We hold the floor.",
    },
  ],
  topicEvents: [
    { rootPostId: "post-filed", voiceMemoTopicIndex: 0 },
    { rootPostId: "post-legal", voiceMemoTopicIndex: 2 },
    { rootPostId: "post-pricing", voiceMemoTopicIndex: 1 },
    { rootPostId: "post-pricing", voiceMemoTopicIndex: 3 },
  ],
  ...overrides,
});

describe("voiceMemoView", () => {
  it("treats a memo with no row yet like a pending one", () => {
    expect(voiceMemoView({ memo: undefined, filedPostId: null })).toBe(PENDING_MEMO_VIEW);
    expect(
      voiceMemoView({ memo: memo({ status: "transcribing" }), filedPostId: null }),
    ).toMatchObject({
      phase: "pending",
      headline: null,
      gist: null,
      lines: [],
      items: [],
      topics: [],
    });
  });

  it("reads the headline, gist, lines in order and actionable items with a padded window", () => {
    const view = voiceMemoView({ memo: memo(), filedPostId: "post-filed" });

    expect(view.headline).toBe("Pricing floor for Acme");
    expect(view.gist).toBe("Bruno wants a floor before the renewal call.");
    expect(view.lines.map(({ seq }) => seq)).toEqual([1, 2]);
    expect(view.items.map(({ kind, text }) => [kind, text])).toEqual([
      ["action", "Send Sam the revised quote"],
      ["ask", "Can legal review the terms?"],
    ]);
    expect(view.items[0]).toMatchObject({
      atMs: 5000,
      window: { fromMs: 0, toMs: 12_000 + VOICE_DO_IT_PAD_MS },
      person: { name: "Bruno St John" },
    });
    expect(view.items[1]?.person).toMatchObject({ number: 2, state: "suggested" });
  });

  it("names confirmed voices, suggests pending ones and numbers unknown ones", () => {
    const { speakers, showSpeakers } = voiceMemoView({ memo: memo(), filedPostId: null });

    expect(speakers.map(({ state, name, isSender }) => [state, name, isSender])).toEqual([
      ["named", "Bruno St John", true],
      ["suggested", "Sam Lee", false],
      ["unnamed", null, false],
    ]);
    expect(showSpeakers).toBe(true);
    expect(speakers.map(({ user }) => user?.image ?? null)).toEqual([
      "avatars/bruno.png",
      null,
      null,
    ]);
  });

  it("marks a guessed voice as probable and still counts it as the person", () => {
    const guessed = { ...bruno, resolution: "auto" as const };
    const view = voiceMemoView({ memo: memo({ speakers: [guessed, sam] }), filedPostId: null });

    expect(view.speakers[0]).toMatchObject({
      state: "probable",
      name: "Bruno St John",
      isSender: true,
    });
    expect(view.items[0]?.person).toMatchObject({ state: "probable", name: "Bruno St John" });
    expect(
      voiceMemoView({ memo: memo({ speakers: [guessed] }), filedPostId: null }).showSpeakers,
    ).toBe(false);
  });

  it("points a merged voice at the person it was merged into", () => {
    const samPatel = { id: "person-sam-patel", name: "Sam Patel", kind: "external" as const };
    const guessedSam: VoiceMemoSpeakerSource = {
      id: "speaker-1",
      index: 1,
      personId: samPatel.id,
      resolution: "auto",
      person: { ...samPatel, memberId: null },
    };
    const mergedSamuel: VoiceMemoSpeakerSource = {
      id: "speaker-2",
      index: 2,
      personId: "person-samuel",
      resolution: "labeled",
      person: {
        id: "person-samuel",
        mergedIntoId: samPatel.id,
        name: "Samuel Patel",
        kind: "external",
        memberId: null,
      },
    };
    const view = voiceMemoView({
      memo: memo({ speakers: [bruno, guessedSam, mergedSamuel] }),
      filedPostId: null,
    });

    expect(view.speakers.map(({ id, state, personId }) => [id, state, personId])).toEqual([
      ["speaker-0", "named", "person-bruno"],
      ["speaker-1", "probable", samPatel.id],
      ["speaker-2", "named", samPatel.id],
    ]);
    expect(view.lines.map(({ speaker }) => speaker?.state)).toEqual(["named", "probable"]);
    expect(
      voiceMemoView({ memo: memo({ speakers: [guessedSam, mergedSamuel] }), filedPostId: null })
        .showSpeakers,
    ).toBe(true);
  });

  it("carries the sender so the row can offer a retry", () => {
    expect(voiceMemoView({ memo: memo({ status: "failed" }), filedPostId: null })).toMatchObject({
      memoId: "memo-1",
      senderMemberId: SENDER,
    });
  });

  it("hides the voices when the only voice is the sender", () => {
    const view = voiceMemoView({ memo: memo({ speakers: [bruno] }), filedPostId: null });

    expect(view.showSpeakers).toBe(false);
  });

  it("shows an open external promise in place of the action it came from", () => {
    const view = voiceMemoView({
      memo: memo({
        promises: [
          {
            id: "person-promise-1",
            personId: "person-sam",
            sourceKey: "memo:memo-1:1",
            text: "Send the revised quote",
            dueAt: null,
            probable: false,
            person: { name: "Sam Lee" },
            owedTo: { user: { name: "Bruno St John" } },
          },
        ],
      }),
      filedPostId: null,
    });

    expect(view.items.map(({ promise }) => promise?.id ?? null)).toEqual([
      "person-promise-1",
      null,
    ]);
    expect(view.items[0]?.promise).toMatchObject({
      ownerName: "Sam Lee",
      owedToName: "Bruno St John",
    });
  });

  it("links the other conversations once each and skips the one the memo is filed in", () => {
    const topicTitles = [
      { postId: "post-filed", title: "Acme renewal" },
      { postId: "post-legal", title: "Contract review queue" },
      { postId: "post-pricing", title: "Q4 pricing floor" },
    ];
    const view = voiceMemoView({ memo: memo(), filedPostId: "post-filed", topicTitles });

    expect(view.topics).toEqual([
      { postId: "post-pricing", title: "Q4 pricing floor" },
      { postId: "post-legal", title: "Contract review queue" },
    ]);
  });

  it("leaves out a topic whose conversation title isn't known", () => {
    const view = voiceMemoView({
      memo: memo(),
      filedPostId: "post-filed",
      topicTitles: [{ postId: "post-legal", title: "Contract review queue" }],
    });

    expect(view.topics).toEqual([{ postId: "post-legal", title: "Contract review queue" }]);
    expect(voiceMemoView({ memo: memo(), filedPostId: "post-filed" }).topics).toEqual([]);
  });

  it("lists every ready memo's topic conversations once, in topic order", () => {
    expect(memoTopicPostIds([memo(), memo({ id: "memo-2", status: "transcribing" })])).toEqual([
      "post-filed",
      "post-pricing",
      "post-legal",
    ]);
  });

  it("links no topics when the topic events don't decode", () => {
    const view = voiceMemoView({
      memo: memo({ topicEvents: [{ rootPostId: "post-legal" }, { malformed: true }] }),
      filedPostId: null,
      topicTitles: [{ postId: "post-legal", title: "Contract review queue" }],
    });

    expect(view.topics).toEqual([]);
  });

  it("falls back to the first line when the memo had no summary", () => {
    const view = voiceMemoView({ memo: memo({ summary: null }), filedPostId: null });

    expect(view.headline).toBe("We hold the floor.");
    expect(view.gist).toBeNull();
    expect(view.items).toEqual([]);
  });

  it("drops a gist that only repeats the headline", () => {
    const view = voiceMemoView({
      memo: memo({
        summary: {
          ...SUMMARY,
          headline: "Testing. Testing. One, two, three.",
          gist: "testing.  Testing. One, two, three",
        },
      }),
      filedPostId: null,
    });

    expect(view.headline).toBe("Testing. Testing. One, two, three.");
    expect(view.gist).toBeNull();
  });

  it("keeps a failed memo's player but shows no transcript", () => {
    expect(voiceMemoView({ memo: memo({ status: "failed" }), filedPostId: null })).toMatchObject({
      phase: "failed",
      headline: null,
      gist: null,
      lines: [],
      topics: [],
    });
  });
});
