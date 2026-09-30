import type { RoomRelationship, RoomStatement } from "./relationshipReads";
import type { LiveTranscriptSegment, OnLiveSegmentOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import { relationshipEcho } from "./relationshipEcho";

const CALL_ID = "call_live_1";
const QUOTED_AT = new Date("2026-09-02T15:04:00.000Z");
const TOLD_AT = new Date("2026-09-22T11:30:00.000Z");

const PRICE: RoomStatement = {
  memoryId: "mem_price",
  text: "Northwind said price per seat is $18 per month",
  company: "Northwind",
  person: "Alex Kim",
  label: "Price per seat",
  citation: {
    observedAt: QUOTED_AT,
    permalink: "https://app.example/circles/sales/conversation/post_1/call/call_old/summary",
    quote: "We're at eighteen dollars a seat now.",
    sourceLabel: "Call · Northwind pricing · 4:12",
  },
};

const CHURN: RoomStatement = {
  memoryId: "mem_churn",
  text: "We told Accel churn rate is 3%",
  company: "Accel",
  person: null,
  label: "Churn rate",
  citation: {
    observedAt: TOLD_AT,
    permalink: null,
    quote: "Churn is sitting at three percent.",
    sourceLabel: "Call · Accel partner meeting · 22:40",
  },
};

const ROOM: RoomRelationship = { consistency: true, figures: [PRICE], told: [CHURN] };

const segment = (
  text: string,
  participantIdentity = "member:mem_fabia",
): LiveTranscriptSegment => ({
  id: "segment_9",
  seq: 9,
  participantIdentity,
  name: "Fabia",
  startMs: 60_000,
  endMs: 64_000,
  text,
  final: true,
  participantId: "participant_fabia",
  listenSessionId: "listen_session_1",
  trackSid: "TR_fabia",
  transcriptVersion: 1,
});

const eventFor = (said: LiveTranscriptSegment): OnLiveSegmentOptions => ({
  callId: CALL_ID,
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_live_1",
  teamSlug: "sales",
  transcriptVersion: 1,
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
  segment: said,
  window: [said],
});

const echoFor = (
  said: LiveTranscriptSegment,
  room: RoomRelationship = ROOM,
  alreadyEchoed = HashSet.empty<string>(),
) => relationshipEcho({ alreadyEchoed, event: eventFor(said), room });

describe("relationshipEcho", () => {
  it("brings back what the company quoted when the room talks about it", () => {
    const echo = echoFor(
      segment("What are they charging per seat now, is it still the same deal?"),
    );

    expect(Option.getOrThrow(echo)).toStrictEqual({
      id: `${CALL_ID}_figure_mem_price`,
      kind: "figure",
      text: "Alex quoted $18 per month",
      quote: PRICE.citation.quote,
      permalink: PRICE.citation.permalink,
      observedAt: QUOTED_AT,
      sourceLabel: PRICE.citation.sourceLabel,
      memberId: null,
      action: null,
      atMs: null,
    });
  });

  it("stays quiet about a figure it already brought up, or a topic nobody raised", () => {
    const pricing = segment("What are they charging per seat now, is it still the same deal?");

    expect(echoFor(pricing, ROOM, HashSet.make(`${CALL_ID}_figure_mem_price`))).toStrictEqual(
      Option.none(),
    );
    expect(echoFor(segment("Let's go through the roadmap for next quarter first."))).toStrictEqual(
      Option.none(),
    );
    expect(echoFor(segment("Per seat?"))).toStrictEqual(Option.none());
  });

  it("points out a number that differs from what we told another company", () => {
    const echo = echoFor(segment("Our churn rate is 5% right now, give or take a little."));

    expect(Option.getOrThrow(echo)).toMatchObject({
      id: `${CALL_ID}_consistency_mem_churn`,
      kind: "consistency",
      text: "You told Accel churn rate is 3%",
      observedAt: TOLD_AT,
      quote: CHURN.citation.quote,
    });
  });

  it("prefers silence when the numbers agree, a guest said it or the checks are off", () => {
    const churn = "Our churn rate is 5% right now, give or take a little.";

    expect(
      echoFor(segment("Our churn rate is 3% right now, give or take a little.")),
    ).toStrictEqual(Option.none());
    expect(echoFor(segment(churn, "guest:participant_alex"))).toStrictEqual(Option.none());
    expect(echoFor(segment(churn), { ...ROOM, consistency: false })).toStrictEqual(Option.none());
    expect(
      echoFor(segment("Our churn is about three percent, give or take a little.")),
    ).toStrictEqual(Option.none());
  });

  it("reads the quoted value after a label with punctuation and skips a figure it cannot read", () => {
    const annual: RoomStatement = {
      ...PRICE,
      memoryId: "mem_annual",
      text: "Northwind said seat (annual) is $200",
      label: "Seat (annual)",
    };
    const unreadable: RoomStatement = {
      ...PRICE,
      memoryId: "mem_discount",
      text: "Northwind said they might discount the seats",
      label: "Seat discount",
    };
    const pricing = segment("What are they charging per seat now, is it still the same deal?");

    expect(
      Option.map(echoFor(pricing, { ...ROOM, figures: [annual] }), ({ text }) => text),
    ).toStrictEqual(Option.some("Alex quoted $200"));
    expect(
      Option.map(echoFor(pricing, { ...ROOM, figures: [unreadable, PRICE] }), ({ id }) => id),
    ).toStrictEqual(Option.some(`${CALL_ID}_figure_mem_price`));
  });
});
