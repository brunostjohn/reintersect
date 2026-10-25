import type { Hit } from "meilisearch";
import type { CirclesById } from "./hitAdapters";
import { describe, expect, it } from "vitest";
import { hitsToResults } from "./hitAdapters";

const CIRCLES: CirclesById = new Map([["circle-1", { slug: "launch", name: "Launch" }]]);

const SAID_AT = 1_700_000_000_000;

const callDocument = {
  callId: "call-1",
  postId: "post-1",
  teamSlug: "launch",
  title: "Partner sync",
  createdAt: SAID_AT,
  speakerName: null,
  summaryKind: null,
  segmentSeq: null,
  messageId: null,
  _federation: { indexUid: "calls", queriesPosition: 0, weightedRankingScore: 0.7 },
};

const turnHit: Hit = {
  ...callDocument,
  id: "callturn_call-1_4",
  kind: "turn",
  text: "We ship the checklist on Friday",
  speakerName: "Ada Lovelace",
  segmentSeq: 4,
  _matchesPosition: { text: [{ start: 12, length: 9 }] },
};

const chatHit: Hit = {
  ...callDocument,
  id: "callchat_chat-9",
  kind: "chat",
  text: "Here is the checklist doc",
  speakerName: "Sam",
  messageId: "chat-9",
};

const agreementHit: Hit = {
  ...callDocument,
  id: "callsum_call-1_agreement_0",
  kind: "summary",
  text: "Ship the checklist on Friday",
  summaryKind: "agreement",
  segmentSeq: 7,
};

const callHit: Hit = {
  ...callDocument,
  id: "call_call-1",
  kind: "call",
  text: "The checklist ships behind a flag",
  _matchesPosition: { text: [{ start: 4, length: 9 }] },
};

const adapt = (hit: Hit, circles?: CirclesById) => hitsToResults({ hits: [hit], circles })[0];

describe("calls index hits", () => {
  it("turns a spoken turn into a row that names its speaker, call and moment", () => {
    expect(adapt(turnHit, CIRCLES)).toEqual({
      key: "callTurn:callturn_call-1_4",
      kind: "callTurn",
      id: "callturn_call-1_4",
      title: "We ship the checklist on Friday",
      context: "Partner sync",
      callId: "call-1",
      callTitle: "Partner sync",
      postId: "post-1",
      circleSlug: "launch",
      circleName: "Launch",
      moment: { part: "turn", seq: 4, speaker: "Ada Lovelace" },
      saidAt: SAID_AT,
      meiliScore: 0.7,
      snippet: [
        { text: "We ship the ", highlighted: false },
        { text: "checklist", highlighted: true },
        { text: " on Friday", highlighted: false },
      ],
    });
  });

  it("shows the whole line when only the meaning matched", () => {
    expect(adapt({ ...turnHit, _matchesPosition: undefined })).toMatchObject({
      circleName: null,
      snippet: [{ text: "We ship the checklist on Friday", highlighted: false }],
    });
  });

  it("leaves a turn without a speaker for the row to name", () => {
    expect(adapt({ ...turnHit, speakerName: null })).toMatchObject({
      moment: { part: "turn", speaker: null },
    });
  });

  it("marks a speaker the voice match only guessed as probable", () => {
    expect(adapt({ ...turnHit, speakerProbable: true })).toMatchObject({
      moment: { part: "turn", speaker: "Probably Ada Lovelace" },
    });
    expect(adapt({ ...chatHit, speakerProbable: true })).toMatchObject({
      moment: { part: "chat", author: "Probably Sam" },
    });
  });

  it("reads an older document without the probable flag as certain", () => {
    expect(adapt({ ...turnHit, speakerProbable: false })).toMatchObject({
      moment: { speaker: "Ada Lovelace" },
    });
    expect(adapt(turnHit)).toMatchObject({ moment: { speaker: "Ada Lovelace" } });
  });

  it("turns a chat message into a row for its author and message", () => {
    expect(adapt(chatHit)).toMatchObject({
      key: "callTurn:callchat_chat-9",
      title: "Here is the checklist doc",
      moment: { part: "chat", messageId: "chat-9", author: "Sam" },
    });
  });

  it("turns a summary item into a row for its kind and cited segment", () => {
    expect(adapt(agreementHit)).toMatchObject({
      key: "callTurn:callsum_call-1_agreement_0",
      title: "Ship the checklist on Friday",
      moment: { part: "summary", seq: 7, summaryKind: "agreement" },
    });
    expect(adapt({ ...agreementHit, segmentSeq: null })).toMatchObject({
      moment: { part: "summary", seq: null },
    });
  });

  it("turns the call itself into a call row with the circle it happened in", () => {
    expect(adapt(callHit, CIRCLES)).toEqual({
      key: "call:call-1",
      kind: "call",
      id: "call-1",
      title: "Partner sync",
      context: "Launch",
      postId: "post-1",
      circleSlug: "launch",
      circleName: "Launch",
      startedAt: SAID_AT,
      mirrored: false,
      meiliScore: 0.7,
      snippet: [
        { text: "The ", highlighted: false },
        { text: "checklist", highlighted: true },
        { text: " ships behind a flag", highlighted: false },
      ],
    });
    expect(adapt({ ...callHit, title: "" })).toMatchObject({
      title: "Call",
      context: "",
      circleName: null,
    });
  });

  it("marks a call mirrored from a connected workspace so it opens in its conversation", () => {
    expect(
      adapt({ ...callHit, id: "callmirror_mirror-1", callId: "mirror-1" }, CIRCLES),
    ).toMatchObject({
      key: "call:mirror-1",
      kind: "call",
      id: "mirror-1",
      postId: "post-1",
      circleSlug: "launch",
      mirrored: true,
    });
  });

  it("drops a document missing what its row needs to link back", () => {
    expect(adapt({ ...turnHit, segmentSeq: null })).toBeUndefined();
    expect(adapt({ ...turnHit, teamSlug: undefined })).toBeUndefined();
    expect(adapt({ ...chatHit, messageId: null })).toBeUndefined();
    expect(adapt({ ...agreementHit, summaryKind: null })).toBeUndefined();
    expect(adapt({ ...callHit, postId: undefined })).toBeUndefined();
  });
});
