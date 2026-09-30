import type { CircleMember, LiveTranscriptSegment } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { detectMoments, spokenFirstName } from "#calls/live/moments";
import { parseNote } from "#calls/live/noteAddress";

const circleMember = (memberId: string, firstName: string): CircleMember => ({
  memberId,
  firstName,
  name: firstName,
  inCircle: true,
});

const CIRCLE = [
  circleMember("member-bruno", "Bruno"),
  circleMember("member-nadia", "Nadia"),
  circleMember("member-al", "Al"),
];

const ROSTER = [...CIRCLE, { ...circleMember("member-austin", "Austin"), inCircle: false }];

const segment = (
  text: string,
  participantIdentity = "member:member-bruno",
): LiveTranscriptSegment => ({
  id: "segment-7",
  seq: 7,
  participantIdentity,
  name: "Bruno",
  startMs: 64_000,
  endMs: 66_000,
  text,
  final: true,
  participantId: "participant-bruno",
  listenSessionId: "session-1",
  trackSid: "TR_bruno_mic",
  transcriptVersion: 1,
});

const kindsOf = (text: string, participantIdentity?: string) =>
  detectMoments({
    segment: segment(text, participantIdentity),
    earlier: [],
    circleMembers: CIRCLE,
  }).map(({ kind }) => kind);

describe("detectMoments", () => {
  it("finds an agreement phrase and cites the segment on the call timeline", () => {
    const moments = detectMoments({
      segment: segment("OK so we agree, annual billing first."),
      earlier: [],
      circleMembers: CIRCLE,
    });

    expect(moments).toStrictEqual([
      {
        id: "segment-7_agreement",
        kind: "agreement",
        atMs: 64_000,
        seq: 7,
        participantIdentity: "member:member-bruno",
        name: "Bruno",
        text: "OK so we agree, annual billing first.",
        mentionedMemberId: null,
      },
    ]);
  });

  it("reads each agreement phrase, curly apostrophes included", () => {
    const phrases = [
      "We decided to drop the trial.",
      "Let’s go with the blue one.",
      "The decision is final.",
      "We're going with Stripe.",
    ];

    expect(phrases.map((text) => kindsOf(text))).toStrictEqual([
      ["agreement"],
      ["agreement"],
      ["agreement"],
      ["agreement"],
    ]);
  });

  it("takes a promise only from a member", () => {
    expect(kindsOf("I'll send the deck tonight.")).toStrictEqual(["promise"]);
    expect(kindsOf("Leave it with me.")).toStrictEqual(["promise"]);
    expect(kindsOf("I'll send the deck tonight.", "guest:participant-9")).toStrictEqual([]);
  });

  it("does not hear a phrase inside a longer word", () => {
    expect(kindsOf("I willingly admit the sandwich was bad.")).toStrictEqual([]);
  });

  it("names the first circle member mentioned who is not the speaker", () => {
    const moments = detectMoments({
      segment: segment("Bruno thinks Nadia's numbers are right."),
      earlier: [],
      circleMembers: CIRCLE,
    });

    expect(moments.map(({ kind, mentionedMemberId }) => [kind, mentionedMemberId])).toStrictEqual([
      ["mention", "member-nadia"],
    ]);
  });

  it("ignores names shorter than three letters and names inside other words", () => {
    expect(kindsOf("Al said the Nadiana plan is fine.")).toStrictEqual([]);
  });

  it("mentions only people in the circle", () => {
    expect(
      detectMoments({
        segment: segment("Austin thinks the numbers are right."),
        earlier: [],
        circleMembers: ROSTER,
      }),
    ).toStrictEqual([]);
  });

  it("hears a first name that is also a common word only when it is capitalised", () => {
    const circle = [
      circleMember("member-will", "Will"),
      circleMember("member-may", "May"),
      circleMember("member-mark", "Mark"),
    ];
    const mentioned = (text: string) =>
      detectMoments({ segment: segment(text), earlier: [], circleMembers: circle }).map(
        ({ kind, mentionedMemberId }) => [kind, mentionedMemberId],
      );

    expect(mentioned("I will send it tomorrow.")).toStrictEqual([["promise", null]]);
    expect(mentioned("We may ship it, mark it as done.")).toStrictEqual([]);
    expect(mentioned("Ask Will about the invoice.")).toStrictEqual([["mention", "member-will"]]);
    expect(mentioned("May has the numbers and Mark has the deck.")).toStrictEqual([
      ["mention", "member-may"],
    ]);
  });

  it("keeps one moment per kind and clips long text", () => {
    const long = `We decided Nadia owns it and I will write it up. ${"More detail. ".repeat(30)}`;
    const moments = detectMoments({ segment: segment(long), earlier: [], circleMembers: CIRCLE });

    expect(moments.map(({ kind }) => kind)).toStrictEqual(["agreement", "promise", "mention"]);
    expect(moments.every(({ text }) => text.length === 240 && text.endsWith("…"))).toBe(true);
  });

  it("hears a note for a circle member other than the speaker", () => {
    const addressed = (text: string, participantIdentity?: string) =>
      detectMoments({
        segment: segment(text, participantIdentity),
        earlier: [],
        circleMembers: CIRCLE,
      })
        .filter(({ kind }) => kind === "note")
        .map(({ mentionedMemberId }) => mentionedMemberId);

    expect(addressed("Note for Nadia: the pricing page needs the new tiers.")).toStrictEqual([
      "member-nadia",
    ]);
    expect(addressed("OK. Please tell Nadia the invoices went out today.")).toStrictEqual([
      "member-nadia",
    ]);
    expect(addressed("A message for Nadia, the deck is in the drive.")).toStrictEqual([
      "member-nadia",
    ]);
    expect(addressed("Let Nadia know that the demo moved to Friday.")).toStrictEqual([
      "member-nadia",
    ]);
    expect(addressed("Remind Nadia to renew the domain before Monday.")).toStrictEqual([
      "member-nadia",
    ]);
  });

  it("hears a note left mid sentence for anyone in the workspace, whatever the case", () => {
    const addressed = (text: string) =>
      detectMoments({ segment: segment(text), earlier: [], circleMembers: ROSTER })
        .filter(({ kind }) => kind === "note")
        .map(({ mentionedMemberId }) => mentionedMemberId);

    expect(
      addressed(
        "Yeah and I think we should leave a note for Austin because he should check out the calls feature",
      ),
    ).toStrictEqual(["member-austin"]);
    expect(
      addressed("we should leave a note for austin because he should check out the calls feature"),
    ).toStrictEqual(["member-austin"]);
    expect(
      addressed("Can you drop a message for Nadia that the deck is in the drive"),
    ).toStrictEqual(["member-nadia"]);
    expect(addressed("I'm leaving a note for Nadia, the invoices went out today.")).toStrictEqual([
      "member-nadia",
    ]);
    expect(addressed("Could you let nadia know the demo moved to Friday?")).toStrictEqual([]);
    expect(addressed("And I'll let Nadia know the demo moved to Friday.")).toStrictEqual([
      "member-nadia",
    ]);
  });

  it("hears no note from a guest, for the speaker, mid sentence, as a question or too short", () => {
    const notes = (text: string, participantIdentity?: string) =>
      kindsOf(text, participantIdentity).filter((kind) => kind === "note");

    expect(notes("Note for Nadia: the pricing page needs tiers.", "guest:p-1")).toStrictEqual([]);
    expect(notes("Note for Bruno: the pricing page needs tiers.")).toStrictEqual([]);
    expect(notes("I wanted to tell Nadia the pricing page needs tiers.")).toStrictEqual([]);
    expect(notes("Tell Nadia whether the pricing page is done?")).toStrictEqual([]);
    expect(notes("Tell Nadia thanks.")).toStrictEqual([]);
    expect(notes("Let Nadia decide.")).toStrictEqual([]);
    expect(notes("Tell me about it, the pricing page is a mess.")).toStrictEqual([]);
    expect(notes("I sent the notes for Nadia to review yesterday.")).toStrictEqual([]);
  });

  it("hears no note for a shared first name unless the last name follows", () => {
    const circle = [
      ...CIRCLE,
      { ...circleMember("member-alex-roy", "Alex"), lastName: "Roy" },
      { ...circleMember("member-alex-kim", " alex "), lastName: "Kim" },
    ];
    const addressed = (text: string) =>
      detectMoments({ segment: segment(text), earlier: [], circleMembers: circle })
        .filter(({ kind }) => kind === "note")
        .map(({ mentionedMemberId }) => mentionedMemberId);

    expect(addressed("Tell Alex the deploy is blocked.")).toStrictEqual([]);
    expect(addressed("Tell Alex Roy the deploy is blocked.")).toStrictEqual(["member-alex-roy"]);
    expect(addressed("Let Alex Roy know the deploy is blocked.")).toStrictEqual([
      "member-alex-roy",
    ]);
    expect(addressed("Tell Nadia the deploy is blocked.")).toStrictEqual(["member-nadia"]);
  });

  it("drops the last name from the note", () => {
    expect(
      parseNote({
        text: "Tell Alex Roy the deploy is blocked.",
        firstName: "Alex",
        lastName: "Roy",
      }),
    ).toStrictEqual(Option.some({ index: 0, rest: "the deploy is blocked." }));
    expect(
      parseNote({ text: "Tell Alex the deploy is blocked.", firstName: "Alex", lastName: "Roy" }),
    ).toStrictEqual(Option.none());
  });

  it("keeps what follows the address as the note", () => {
    expect(
      parseNote({ text: "Let Nadia know that the demo moved to Friday.", firstName: "Nadia" }),
    ).toStrictEqual(Option.some({ index: 0, rest: "the demo moved to Friday." }));
    expect(
      Option.map(
        parseNote({ text: "Right, tell Nadia to renew the domain soon", firstName: "Nadia" }),
        ({ rest }) => rest,
      ),
    ).toStrictEqual(Option.some("renew the domain soon"));
    expect(parseNote({ text: "tell nadia the tiers are live", firstName: "Nadia" })).toStrictEqual(
      Option.some({ index: 0, rest: "the tiers are live" }),
    );
  });

  it("hears a request from anyone in the room", () => {
    expect(kindsOf("Can we get the Q2 numbers before we decide?")).toStrictEqual(["request"]);
    expect(kindsOf("Could someone pull up last month's churn?", "guest:p-1")).toStrictEqual([
      "request",
    ]);
    expect(kindsOf("Let’s find out what the vendor charges.")).toStrictEqual(["request"]);
    expect(kindsOf("We can get there by Friday.")).toStrictEqual([]);
  });

  it("names a speaker by the first word of their display name", () => {
    expect(spokenFirstName("Bruno St John")).toBe("Bruno");
    expect(spokenFirstName("  Nadia ")).toBe("Nadia");
  });
});

describe("detectMoments after a name said alone", () => {
  const line = (
    seq: number,
    startMs: number,
    text: string,
    participantIdentity = "member:member-bruno",
  ): LiveTranscriptSegment => ({
    ...segment(text, participantIdentity),
    id: `segment-${seq}`,
    seq,
    startMs,
    endMs: startMs + 1500,
  });
  const ADDRESS = line(6, 60_000, "Note for Nadia.");
  const notesAfter = (earlier: ReadonlyArray<LiveTranscriptSegment>, next: LiveTranscriptSegment) =>
    detectMoments({ segment: next, earlier, circleMembers: CIRCLE }).filter(
      ({ kind }) => kind === "note",
    );

  it("takes the speaker's next line as the note and cites the line with the name", () => {
    const body = line(7, 62_000, "The digest needs a quiet hours setting before we ship it.");

    expect(notesAfter([ADDRESS], body)).toStrictEqual([
      {
        id: "segment-6_note",
        kind: "note",
        atMs: 60_000,
        seq: 6,
        participantIdentity: "member:member-bruno",
        name: "Bruno",
        text: "Note for Nadia. The digest needs a quiet hours setting before we ship it.",
        mentionedMemberId: "member-nadia",
      },
    ]);
  });

  it("hears the name alone however the address is said", () => {
    const body = line(7, 62_000, "the invoices went out today.");
    const addressed = (text: string) =>
      notesAfter([line(6, 60_000, text)], body).map(({ mentionedMemberId }) => mentionedMemberId);

    expect(addressed("Tell Nadia.")).toStrictEqual(["member-nadia"]);
    expect(addressed("Remind Nadia, please.")).toStrictEqual(["member-nadia"]);
    expect(addressed("OK. Message for Nadia:")).toStrictEqual(["member-nadia"]);
    expect(addressed("Let Nadia know that")).toStrictEqual(["member-nadia"]);
    expect(addressed("So we should leave a note for nadia.")).toStrictEqual(["member-nadia"]);
    expect(addressed("Tell Nadia?")).toStrictEqual([]);
    expect(addressed("I wanted to tell Nadia.")).toStrictEqual([]);
    expect(addressed("Tell Nadia thanks.")).toStrictEqual([]);
  });

  it("hears no note when nothing follows in time, someone else speaks, or a guest spoke", () => {
    const body = "The digest needs a quiet hours setting.";
    const late = line(7, 63_600, body);
    const nadia = line(7, 62_000, body, "member:member-nadia");
    const guestAddress = line(6, 60_000, "Note for Nadia.", "guest:p-1");
    const guestBody = line(7, 62_000, body, "guest:p-1");

    expect(notesAfter([], ADDRESS)).toStrictEqual([]);
    expect(notesAfter([ADDRESS], late)).toStrictEqual([]);
    expect(notesAfter([ADDRESS], nadia)).toStrictEqual([]);
    expect(notesAfter([guestAddress], guestBody)).toStrictEqual([]);
  });

  it("hears no note when the words after the name are a question", () => {
    const question = line(7, 62_000, "Can you check the digest settings?");
    const more = line(8, 64_000, "And the quiet hours.");

    expect(notesAfter([ADDRESS], question)).toStrictEqual([]);
    expect(notesAfter([ADDRESS, question], more)).toStrictEqual([]);
  });

  it("waits for enough words and hears the note once", () => {
    const start = line(7, 62_000, "The digest");
    const rest = line(8, 64_000, "needs quiet hours.");
    const after = line(9, 66_000, "Anyway, next topic.");

    expect(notesAfter([ADDRESS], start)).toStrictEqual([]);
    expect(notesAfter([ADDRESS, start], rest).map(({ id, text }) => [id, text])).toStrictEqual([
      ["segment-6_note", "Note for Nadia. The digest needs quiet hours."],
    ]);
    expect(notesAfter([ADDRESS, start, rest], after)).toStrictEqual([]);
  });

  it("keeps a note said in one line on that line", () => {
    const whole = line(7, 62_000, "Note for Nadia: the pricing page needs the new tiers.");

    expect(notesAfter([ADDRESS], whole).map(({ id, text }) => [id, text])).toStrictEqual([
      ["segment-7_note", "Note for Nadia: the pricing page needs the new tiers."],
    ]);
  });
});
