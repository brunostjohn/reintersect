import type { DecisionCallReference, DecisionCallResourcePart } from "@reintersect/decisions";
import type { VoiceResolution } from "@reintersect/voice";
import type { DecisionCallPartsSource, DecisionCallSegment } from "#decisions/callTypes";
import { describe, expect, it } from "@effect/vitest";
import { appUrl } from "@reintersect/effect/utils";
import { HashSet } from "effect";
import { budgetDecisionCallReferences, selectDecisionCallParts } from "./callParts";

const source: DecisionCallPartsSource = {
  callId: "call-1",
  postId: "post-1",
  teamSlug: "launch",
  transcriptVersion: 4,
  timelineOriginMs: Date.parse("2026-09-30T10:00:00.000Z"),
};

interface SegmentOptions {
  readonly seq: number;
  readonly startMs: number;
  readonly text?: string;
  readonly kind?: "member" | "guest" | "agent" | "external" | "voice";
  readonly guestName?: string | null;
  readonly workspaceName?: string | null;
  readonly memberId?: string | null;
  readonly personName?: string | null;
  readonly voiceIndex?: number | null;
  readonly voiceResolution?: VoiceResolution | null;
}

const ADA_USER = { name: "", firstName: "Ada", lastName: "Lovelace" };

const segment = ({
  seq,
  startMs,
  text = `segment ${seq}`,
  kind = "member",
  guestName = null,
  workspaceName = null,
  memberId = kind === "member" ? "member-ada" : null,
  personName = null,
  voiceIndex = null,
  voiceResolution = null,
}: SegmentOptions): DecisionCallSegment => ({
  id: `segment-${seq}`,
  seq,
  participantId: `participant-${kind}`,
  startMs,
  endMs: startMs + 1000,
  text,
  participant: {
    kind,
    guestName,
    memberId,
    personId: personName === null ? null : `person-${personName}`,
    voiceIndex,
    voiceResolution,
    actor: kind === "external" ? { externalWorkspaceName: workspaceName } : null,
    person: personName === null ? null : { name: personName },
    member: memberId === null ? null : { user: ADA_USER },
  },
});

interface CallPartOptions {
  readonly partId: string;
  readonly createdAt: string;
  readonly text: string;
  readonly seq?: number;
}

const callPart = ({
  partId,
  createdAt,
  text,
  seq = 0,
}: CallPartOptions): DecisionCallResourcePart => ({
  kind: "transcript",
  partId,
  author: "Ada",
  bot: false,
  url: `https://app.reintersect.com/circles/launch/conversation/post-1/call/call-1/summary?pane=transcript&segment=${seq}&transcriptVersion=4&source=citation`,
  text,
  truncated: false,
  createdAt,
  call: {
    callId: "call-1",
    transcriptVersion: 4,
    segmentId: partId,
    seq,
    participantId: "participant-member",
    speakerKind: "member",
    startMs: seq * 1000,
    endMs: seq * 1000 + 1000,
  },
});

interface CallReferenceOptions {
  readonly callId: string;
  readonly endedAt: string;
  readonly parts: readonly DecisionCallResourcePart[];
  readonly unavailableReason?: DecisionCallReference["unavailableReason"];
}

const callReference = ({
  callId,
  endedAt,
  parts,
  unavailableReason = null,
}: CallReferenceOptions): DecisionCallReference => ({
  kind: "resource",
  provider: "reintersect",
  objectKind: "call",
  referenceId: `reintersect:call:${callId}`,
  identifier: `call:${callId}`,
  callId,
  transcriptVersion: 4,
  label: "Capacity call",
  emoji: null,
  contextLabel: "Call",
  state: null,
  url: `https://app.reintersect.com/circles/launch/conversation/post-1/call/${callId}/summary`,
  startedAt: null,
  endedAt,
  summaryContext: "The call summary stays available.",
  linkedToPost: true,
  parts,
  capturedAt: "2026-09-30T14:00:00.000Z",
  coverage: "complete",
  omittedKinds: [],
  unavailableReason,
});

describe("selectDecisionCallParts", () => {
  it("keeps the newest turns and cited turns with their neighbors before older material", () => {
    const segments = [
      segment({ seq: 0, startMs: 0, text: "a".repeat(3000) }),
      segment({ seq: 1, startMs: 5000, text: "b".repeat(3000) }),
      segment({ seq: 2, startMs: 10_000, text: "c".repeat(3000) }),
      segment({ seq: 3, startMs: 15_000, text: "d".repeat(15_000) }),
      ...Array.from({ length: 6 }, (_, index) =>
        segment({
          seq: index + 4,
          startMs: 20_000 + index * 5000,
          text: "e".repeat(4000),
        }),
      ),
    ];

    const result = selectDecisionCallParts({
      source,
      segments,
      cited: HashSet.fromIterable([1]),
    });

    expect(result.parts.map(({ call }) => call.seq)).toStrictEqual([0, 1, 2, 4, 5, 6, 7, 8, 9]);
    expect(result.parts.some(({ call }) => call.seq === 9)).toBe(true);
    expect(result.partial).toBe(true);
  });

  it("keeps original text and speaker provenance with an absolute versioned permalink", () => {
    const result = selectDecisionCallParts({
      source,
      segments: [
        segment({ seq: 0, startMs: 1000, text: " Ada said this. ", kind: "member" }),
        segment({ seq: 1, startMs: 6000, text: "Guest said this.", kind: "guest" }),
        segment({ seq: 2, startMs: 11_000, text: "Agent noted this.", kind: "agent" }),
      ],
      cited: HashSet.fromIterable([0]),
    });

    expect(
      result.parts.map(({ author, bot, text, url, call, createdAt }) => ({
        author,
        bot,
        text,
        url,
        call,
        createdAt,
      })),
    ).toStrictEqual([
      {
        author: "Ada Lovelace",
        bot: false,
        text: " Ada said this. ",
        url: `${appUrl}/circles/launch/conversation/post-1/call/call-1/summary?source=citation&pane=transcript&segment=0&transcriptVersion=4`,
        createdAt: "2026-09-30T10:00:01.000Z",
        call: {
          callId: "call-1",
          transcriptVersion: 4,
          segmentId: "segment-0",
          seq: 0,
          participantId: "participant-member",
          speakerKind: "member",
          startMs: 1000,
          endMs: 2000,
        },
      },
      {
        author: "Guest",
        bot: false,
        text: "Guest said this.",
        url: `${appUrl}/circles/launch/conversation/post-1/call/call-1/summary?source=citation&pane=transcript&segment=1&transcriptVersion=4`,
        createdAt: "2026-09-30T10:00:06.000Z",
        call: {
          callId: "call-1",
          transcriptVersion: 4,
          segmentId: "segment-1",
          seq: 1,
          participantId: "participant-guest",
          speakerKind: "guest",
          startMs: 6000,
          endMs: 7000,
        },
      },
      {
        author: null,
        bot: true,
        text: "Agent noted this.",
        url: `${appUrl}/circles/launch/conversation/post-1/call/call-1/summary?source=citation&pane=transcript&segment=2&transcriptVersion=4`,
        createdAt: "2026-09-30T10:00:11.000Z",
        call: {
          callId: "call-1",
          transcriptVersion: 4,
          segmentId: "segment-2",
          seq: 2,
          participantId: "participant-agent",
          speakerKind: "agent",
          startMs: 11_000,
          endMs: 12_000,
        },
      },
    ]);
    expect(result.partial).toBe(false);
  });

  it("cites a person from a connected workspace as a named guest", () => {
    const result = selectDecisionCallParts({
      source,
      segments: [
        segment({
          seq: 0,
          startMs: 0,
          text: "Thursday works for us.",
          kind: "external",
          guestName: "Aaron Boodman",
          workspaceName: "Rocicorp",
        }),
      ],
      cited: HashSet.empty(),
    });

    expect(result.parts).toHaveLength(1);
    expect(result.parts[0]).toMatchObject({
      author: "Aaron Boodman (Rocicorp)",
      bot: false,
      call: { participantId: "participant-external", speakerKind: "guest" },
    });
  });

  it("cites a room voice as its member when the voice carries one", () => {
    const result = selectDecisionCallParts({
      source,
      segments: [
        segment({
          seq: 0,
          startMs: 0,
          kind: "voice",
          memberId: "member-ada",
          personName: "Ada Lovelace",
          voiceIndex: 0,
        }),
      ],
      cited: HashSet.empty(),
    });

    expect(result.parts[0]).toMatchObject({
      author: "Ada Lovelace",
      bot: false,
      call: { participantId: "participant-voice", speakerKind: "member" },
    });
  });

  it("cites an unlabeled room voice as a guest under its person or voice number", () => {
    const result = selectDecisionCallParts({
      source,
      segments: [
        segment({ seq: 0, startMs: 0, kind: "voice", personName: "Dana Okafor", voiceIndex: 0 }),
        segment({ seq: 1, startMs: 2000, kind: "voice", voiceIndex: 2 }),
      ],
      cited: HashSet.empty(),
    });

    expect(
      result.parts.map(({ author, call }) => [author, call?.speakerKind ?? null]),
    ).toStrictEqual([
      ["Dana Okafor", "guest"],
      ["Voice 3", "guest"],
    ]);
  });

  it("flags a guessed voice's lines as probable and keeps the stored author plain", () => {
    const result = selectDecisionCallParts({
      source,
      segments: [
        segment({
          seq: 0,
          startMs: 0,
          kind: "voice",
          personName: "Dana Okafor",
          voiceIndex: 0,
          voiceResolution: "auto",
        }),
        segment({ seq: 1, startMs: 2000 }),
      ],
      cited: HashSet.empty(),
    });

    expect(result.parts.map(({ author, probable }) => [author, probable])).toStrictEqual([
      ["Dana Okafor", true],
      ["Ada Lovelace", false],
    ]);
  });

  it("keeps whole final segments from an oversized final turn without clipping", () => {
    const result = selectDecisionCallParts({
      source,
      segments: Array.from({ length: 4 }, (_, index) =>
        segment({ seq: index, startMs: index * 100, text: String(index).repeat(15_000) }),
      ),
      cited: HashSet.empty(),
    });

    expect(result.parts.map(({ call, text }) => [call.seq, text.length])).toStrictEqual([
      [2, 15_000],
      [3, 15_000],
    ]);
    expect(result.parts[1]?.text).toBe("3".repeat(15_000));
    expect(result.partial).toBe(true);
  });

  it("caps each call at 250 whole transcript parts", () => {
    const result = selectDecisionCallParts({
      source,
      segments: Array.from({ length: 251 }, (_, seq) =>
        segment({ seq, startMs: seq * 10, text: "x" }),
      ),
      cited: HashSet.empty(),
    });

    expect(result.parts).toHaveLength(250);
    expect(result.parts[0]?.call.seq).toBe(1);
    expect(result.parts.at(-1)?.call.seq).toBe(250);
    expect(result.parts.every(({ truncated }) => !truncated)).toBe(true);
    expect(result.partial).toBe(true);
  });

  it("does not make blank transcript text citable", () => {
    const result = selectDecisionCallParts({
      source,
      segments: [segment({ seq: 0, startMs: 0, text: " \n\t " })],
      cited: HashSet.fromIterable([0]),
    });

    expect(result).toStrictEqual({ parts: [], partial: false, unavailableReason: "empty" });
  });

  it("omits malformed stored timing before it can consume the transcript budget", () => {
    const original = segment({ seq: 0, startMs: 0, text: "We accepted the revised launch date." });
    const malformed = {
      ...segment({ seq: 1, startMs: 5000, text: "x".repeat(40_000) }),
      endMs: 4000,
    };
    const result = selectDecisionCallParts({
      source,
      segments: [original, malformed],
      cited: HashSet.empty(),
    });

    expect(result.parts.map(({ partId }) => partId)).toEqual([original.id]);
    expect(result.parts[0]?.text).toBe(original.text);
    expect(result.partial).toBe(true);
  });
});

describe("budgetDecisionCallReferences", () => {
  it("keeps newest whole parts across references and preserves metadata for omissions", () => {
    const olderPart = callPart({
      partId: "old-segment",
      createdAt: "2026-09-30T10:10:00.000Z",
      text: "older",
    });
    const newerPart = callPart({
      partId: "new-segment",
      createdAt: "2026-09-30T12:10:00.000Z",
      text: "newer",
    });
    const references = [
      callReference({
        callId: "old-call",
        endedAt: "2026-09-30T11:00:00.000Z",
        parts: [olderPart],
      }),
      callReference({
        callId: "new-call",
        endedAt: "2026-09-30T13:00:00.000Z",
        parts: [newerPart],
      }),
    ];
    const newestCost = JSON.stringify(newerPart).length + 1;
    const result = budgetDecisionCallReferences({
      references,
      room: 2 * 128 + newestCost,
    });

    expect(result.used).toBe(newestCost);
    expect(result.used).toBeLessThanOrEqual(2 * 128 + newestCost);
    expect(result.references[0]).toMatchObject({
      callId: "old-call",
      summaryContext: "The call summary stays available.",
      parts: [],
      coverage: "partial",
      omittedKinds: ["transcript"],
      unavailableReason: "budget",
    });
    expect(result.references[1]).toMatchObject({
      callId: "new-call",
      parts: [newerPart],
      unavailableReason: null,
    });
  });

  it("keeps existing unavailable reasons when no transcript parts fit", () => {
    const references = [
      callReference({
        callId: "pending",
        endedAt: "2026-09-30T11:00:00.000Z",
        parts: [],
        unavailableReason: "pending",
      }),
      callReference({
        callId: "empty",
        endedAt: "2026-09-30T11:00:00.000Z",
        parts: [],
        unavailableReason: "empty",
      }),
      callReference({
        callId: "provider-error",
        endedAt: "2026-09-30T11:00:00.000Z",
        parts: [],
        unavailableReason: "provider_error",
      }),
    ];

    const result = budgetDecisionCallReferences({ references, room: 0 });

    expect(result.used).toBe(0);
    expect(result.references.map(({ unavailableReason }) => unavailableReason)).toStrictEqual([
      "pending",
      "empty",
      "provider_error",
    ]);
  });
});
