import type {
  CircleChatRelatedCardRow,
  CircleChatStreamCardRow,
  CircleChatStreamRow,
} from "@reintersect/zero";
import type { PostCountsSource } from "@reintersect/zero/helpers";
import type {
  CallParticipantSource,
  CardDetailSource,
  MessageSource,
  ProactiveRelatedSource,
  StreamCardSource,
  StreamSource,
} from "./rowSources";
import { describe, expect, expectTypeOf, it } from "vitest";
import { replyTargetOf } from "$lib/components/circleChat/chat/chatRowActions";
import {
  type CardOptions,
  cardRow,
  citedRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
  messageEntry,
  messageSource,
  reactionRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { postCountsFixture } from "$lib/story/turnStateFixtures";
import { filingState, statusChip } from "./rowLabels";
import {
  messageRow,
  paneMessageRow,
  streamLabel,
  streamRow,
  streamRows,
  withMessageCards,
} from "./rows";

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

const card = (overrides: Partial<CardOptions> = {}): CardDetailSource =>
  cardRow({
    conversation: "typing",
    title: "Typing indicators acting weird",
    titleSource: "machine",
    phase: "waiting",
    phaseSource: "machine",
    phaseChangedAt: AT,
    createdAt: AT,
    lastMessageAt: AT,
    whereStands: null,
    starter: KAI,
    members: [],
    statusChanges: [],
    commentCount: 3,
    agreed: null,
    decided: false,
    ...overrides,
  });

it("skips quotes in the composer reply preview without changing the message text", () => {
  const row = messageRow(
    {
      ...messageSource({
        id: "quoted",
        person: KAI,
        text: "",
        createdAt: AT,
        postId: null,
        filing: "machine",
      }),
      content: {
        type: "doc",
        content: [
          {
            type: "quote",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Earlier context" }] }],
          },
          { type: "paragraph", content: [{ type: "text", text: "My response" }] },
        ],
      },
    },
    { ...CONTEXT, entryId: "entry-quoted" },
  );

  expect(replyTargetOf(row)).toMatchObject({ snippet: "My response", attachmentCount: 0 });
  expect(row.plainText).toBe("Earlier context My response");
});

describe("filingState", () => {
  it("tells pending, small talk and unfiled apart when there's no conversation", () => {
    expect(filingState({ filing: "pending", postId: null })).toStrictEqual({ kind: "pending" });
    expect(filingState({ filing: "machine", postId: null })).toStrictEqual({ kind: "smallTalk" });
    expect(filingState({ filing: "corrected", postId: null })).toStrictEqual({ kind: "unfiled" });
  });

  it("keeps who filed a message into a conversation", () => {
    expect(filingState({ filing: "machine", postId: "post-1" })).toStrictEqual({
      kind: "filed",
      conversationId: "post-1",
      provisional: false,
    });
    expect(filingState({ filing: "explicit", postId: "post-1" })).toStrictEqual({
      kind: "explicit",
      conversationId: "post-1",
    });
    expect(filingState({ filing: "corrected", postId: "post-1" })).toStrictEqual({
      kind: "corrected",
      conversationId: "post-1",
    });
  });
});

describe("statusChip", () => {
  it("falls back to the phase when the circle status isn't active", () => {
    const proposed: CardDetailSource = {
      ...card(),
      circleStatus: { id: "status-1", label: "In review", state: "proposed" },
    };
    const active: CardDetailSource = {
      ...card(),
      circleStatus: { id: "status-1", label: "In review", state: "active" },
    };
    const options = { ...CONTEXT, waitingOn: [], latest: undefined };

    expect(statusChip({ ...options, card: proposed }).label).toBeNull();
    expect(statusChip({ ...options, card: active }).label).toBe("In review");
  });

  it("names the person who set it and quotes the message behind it", () => {
    const why = citedRow({ id: "m-1", person: KAI, text: "moving this to waiting", createdAt: AT });
    const status = statusChip({
      ...CONTEXT,
      card: card({ phaseSource: "person" }),
      waitingOn: [],
      latest: {
        id: "change-1",
        fromPhase: "discussing",
        toPhase: "waiting",
        toStatusId: null,
        source: "person",
        waitingOnMemberIds: [],
        createdAt: AT,
        toStatus: undefined,
        actorMember: memberRow(KAI),
        whyMessage: why,
      },
    });

    expect(status.setBy).toMatchObject({ kind: "person", author: { shortName: "Kai" } });
    expect(status.why).toMatchObject({ messageId: "m-1", snippet: "moving this to waiting" });
  });

  it("ignores a change that no longer matches the phase", () => {
    const status = statusChip({
      ...CONTEXT,
      card: card({ phase: "doing" }),
      waitingOn: [],
      latest: {
        id: "change-1",
        fromPhase: null,
        toPhase: "waiting",
        toStatusId: null,
        source: "machine",
        waitingOnMemberIds: [],
        createdAt: AT,
      },
    });

    expect(status.why).toBeNull();
    expect(status.setBy).toStrictEqual({ kind: "machine", cause: null });
  });
});

describe("streamRow", () => {
  it("maps a filed message with its author, reactions and a missing reply, and no label of its own", () => {
    const row = streamRow(
      messageEntry("entry-1", {
        ...messageSource({
          id: "m-2",
          person: THEO,
          text: "+1 on killing it",
          createdAt: AT,
          postId: "post-typing",
          filing: "machine",
          reactions: [reactionRow({ id: "r-1", emoji: "👍", person: KAI })],
        }),
        replyToMessageId: "m-gone",
      }),
      CONTEXT,
    );

    expect(row).toMatchObject({
      kind: "message",
      entryId: "entry-1",
      plainText: "+1 on killing it",
      isGif: false,
      author: { isViewer: true, shortName: "Theo" },
      filing: { kind: "filed", conversationId: "post-typing" },
      conversation: null,
      replyTo: { kind: "unavailable", messageId: "m-gone" },
    });
    expect(row?.kind === "message" && row.reactions.map(({ emoji }) => emoji)).toStrictEqual([
      "👍",
    ]);
  });

  it("labels a message from its conversation's card read and keeps the rest of the row", () => {
    const row = streamRow(
      messageEntry(
        "entry-1",
        messageSource({
          id: "m-2",
          person: THEO,
          text: "+1 on killing it",
          createdAt: AT,
          postId: "post-typing",
          filing: "machine",
        }),
      ),
      CONTEXT,
    );
    const labelled =
      row?.kind === "message"
        ? withMessageCards(row, { conversation: streamLabel(card(), CONTEXT), related: null })
        : null;

    expect(labelled).toMatchObject({
      plainText: "+1 on killing it",
      conversation: {
        conversationId: "post-typing",
        title: "Typing indicators acting weird",
        href: "/circles/launch/conversation/post-typing",
        status: { phase: "waiting", label: null },
      },
      proactive: null,
    });
    expect(labelled?.content).toBe(row?.kind === "message" ? row.content : undefined);
  });

  it("skips quoted content in an inline reply target snippet", () => {
    const replyTo = {
      ...citedRow({ id: "m-quoted", person: KAI, text: "", createdAt: AT - 1000 }),
      content: {
        type: "doc",
        content: [
          {
            type: "quote",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Earlier context" }] }],
          },
          { type: "paragraph", content: [{ type: "text", text: "My response" }] },
        ],
      },
    };
    const row = streamRow(
      messageEntry(
        "entry-reply",
        messageSource({
          id: "m-reply",
          person: THEO,
          text: "Following up",
          createdAt: AT,
          postId: null,
          filing: "pending",
          replyTo,
        }),
      ),
      CONTEXT,
    );

    expect(row).toMatchObject({
      kind: "message",
      replyTo: { kind: "message", messageId: "m-quoted", snippet: "My response" },
    });
  });

  it("keeps the full content for editing and the update time for the render cache", () => {
    const source = messageSource({
      id: "m-3",
      person: THEO,
      text: "new hero on staging",
      createdAt: AT,
      postId: null,
      filing: "pending",
    });
    const withUpload = {
      ...source,
      updatedAt: AT + 5000,
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "new hero on staging" }] },
          { type: "image", attrs: { id: "upload-1", src: "blob:1" } },
        ],
      },
    };
    const row = streamRow(messageEntry("entry-3", withUpload), CONTEXT);

    expect(row).toMatchObject({ kind: "message", updatedAt: AT + 5000 });
    expect(row?.kind === "message" && row.sourceContent.content).toHaveLength(2);
    expect(row?.kind === "message" && row.content?.content).toHaveLength(1);
  });

  it("carries when a moved message was said and keeps its arrival time", () => {
    const source = messageSource({
      id: "m-moved",
      person: KAI,
      text: "Can we move the offsite to the 24th?",
      createdAt: AT,
      postId: "post-typing",
      filing: "explicit",
    });
    const saidAt = AT - 2 * 86_400_000;

    expect(streamRow(messageEntry("entry-moved", { ...source, saidAt }), CONTEXT)).toMatchObject({
      kind: "message",
      createdAt: AT,
      saidAt,
    });
    expect(
      paneMessageRow({ id: "event-moved", reply: { ...source, saidAt } }, CONTEXT),
    ).toMatchObject({ createdAt: AT, saidAt });
  });

  it("reads a message that was never moved as said when it arrived", () => {
    const source = messageSource({
      id: "m-plain",
      person: KAI,
      text: "morning",
      createdAt: AT,
      postId: null,
      filing: "pending",
    });

    expect(streamRow(messageEntry("entry-plain", source), CONTEXT)).toMatchObject({ saidAt: null });
    expect(
      streamRow(messageEntry("entry-null", { ...source, saidAt: null }), CONTEXT),
    ).toMatchObject({ saidAt: null });
  });

  it("falls back to the edit or creation time when the source has no update time", () => {
    const row = streamRow(
      messageEntry(
        "entry-4",
        messageSource({
          id: "m-4",
          person: KAI,
          text: "fixed",
          createdAt: AT,
          editedAt: AT + 60_000,
          postId: null,
          filing: "pending",
        }),
      ),
      CONTEXT,
    );

    expect(row).toMatchObject({ updatedAt: AT + 60_000 });
  });

  it("carries an answered hint with its sources and drops one with nothing to show", () => {
    const decision = {
      kind: "decision",
      decisionId: "decision-digest",
      postId: "post-digest",
      teamSlug: "launch",
      title: "Digest windows are four hours",
      permalink: "https://app.reintersect.com/circles/launch/conversation/post-digest",
    };
    const asked = messageSource({
      id: "m-ask",
      person: KAI,
      text: "how long is the digest window now?",
      createdAt: AT,
      postId: null,
      filing: "pending",
    });
    const hinted = (hint: NonNullable<MessageSource["hint"]>) =>
      streamRow(messageEntry("entry-ask", { ...asked, hint }), CONTEXT);
    const answered = {
      id: "hint-1",
      status: "answered",
      answer: "Four hours.",
      citations: [decision],
    };

    expect(hinted({ ...answered, status: "answered" })).toMatchObject({
      hint: { id: "hint-1", answer: "Four hours.", citations: [decision] },
    });
    expect(
      paneMessageRow(
        { id: "event-ask", reply: { ...asked, hint: { ...answered, status: "answered" } } },
        CONTEXT,
      ),
    ).toMatchObject({ hint: { answer: "Four hours." } });
    expect(hinted({ ...answered, status: "none", answer: null, citations: [] })).toMatchObject({
      hint: null,
    });
    expect(hinted({ ...answered, status: "failed" })).toMatchObject({ hint: null });
    expect(hinted({ ...answered, status: "answered", answer: "  " })).toMatchObject({ hint: null });
    expect(
      hinted({ ...answered, status: "answered", citations: [{ kind: "memory", memoryId: 3 }] }),
    ).toMatchObject({ hint: null });
    expect(streamRow(messageEntry("entry-plain", asked), CONTEXT)).toMatchObject({ hint: null });
  });

  it("shows up to three repliers on an anchor, never its author", () => {
    const participant = (person: FixturePerson) => ({
      memberId: memberIdOf(person.id),
      participant: true,
      waitingOn: false,
      member: memberRow(person),
    });
    const people: ReadonlyArray<FixturePerson> = [
      KAI,
      THEO,
      { id: "ada", name: "Ada Okafor", kind: "member" },
      { id: "mira", name: "Mira Santos", kind: "member" },
      { id: "juno", name: "Juno Park", kind: "member" },
    ];
    const anchorCard = { ...card(), members: people.map(participant) };
    const entry: StreamSource = {
      id: "entry-anchor",
      kind: "conversation",
      createdAt: AT,
      post: {
        id: anchorCard.id,
        content: { type: "doc", content: [] },
        ...postCountsFixture({ id: anchorCard.id, commentCount: 9 }),
        authorId: memberIdOf("kai"),
        card: anchorCard,
        reactions: [],
      },
    };
    const row = streamRow(entry, CONTEXT);

    expect(row?.kind === "anchor" && row.repliers.map(({ shortName }) => shortName)).toStrictEqual([
      "Theo",
      "Ada",
      "Mira",
    ]);
  });

  it("groups an anchor's reactions by emoji", () => {
    const anchorCard = card();
    const row = streamRow(
      {
        id: "entry-anchor-reacted",
        kind: "conversation",
        createdAt: AT,
        post: {
          id: anchorCard.id,
          content: { type: "doc", content: [] },
          ...postCountsFixture({ id: anchorCard.id, commentCount: 2 }),
          authorId: memberIdOf("kai"),
          card: anchorCard,
          reactions: [
            reactionRow({ id: "r-eyes-kai", emoji: "👀", person: KAI }),
            reactionRow({ id: "r-eyes-theo", emoji: "👀", person: THEO }),
            reactionRow({ id: "r-ship-theo", emoji: "🚢", person: THEO }),
          ],
        },
      },
      CONTEXT,
    );

    expect(
      row?.kind === "anchor" &&
        row.reactions.map(({ emoji, actors }) => [emoji, actors.map(({ memberId }) => memberId)]),
    ).toStrictEqual([
      ["👀", [memberIdOf("kai"), memberIdOf("theo")]],
      ["🚢", [memberIdOf("theo")]],
    ]);
  });

  it("maps a call and reads the headline from its summary", () => {
    const entry: StreamSource = {
      id: "entry-call",
      kind: "call",
      createdAt: AT,
      call: {
        id: "call-1",
        postId: "post-call",
        title: null,
        status: "ended",
        scheduledFor: null,
        startedAt: AT,
        durationSeconds: 600,
        endReason: "roomFinished",
        processingStatus: "ready",
        origin: "call",
        liveHeadline: null,
        summary: { headline: "Pricing lands at 15 a seat" },
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [{ id: "participant-kai" }, { id: "participant-theo" }],
      },
    };

    expect(streamRow(entry, CONTEXT)).toMatchObject({
      kind: "call",
      call: {
        status: "ended",
        participantCount: 2,
        headline: "Pricing lands at 15 a seat",
        nobodyJoined: false,
      },
    });
  });

  it("names a meeting by its conversation, then its own title, then nothing", () => {
    const meeting = (call: Partial<NonNullable<StreamSource["call"]>>): StreamSource => ({
      id: "entry-call",
      kind: "call",
      createdAt: AT,
      call: {
        id: "call-1",
        postId: "post-call",
        title: null,
        status: "ended",
        scheduledFor: null,
        startedAt: AT,
        durationSeconds: 600,
        endReason: "roomFinished",
        processingStatus: "ready",
        origin: "room",
        liveHeadline: null,
        summary: null,
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [],
        ...call,
      },
    });
    const written = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Q4 launch readiness" }] }],
    };
    const untitled = { type: "doc", content: [{ type: "paragraph", content: [] }] };

    expect(
      streamRow(
        meeting({ title: "Weekly sync", post: { title: written, aiGeneratedTitle: null } }),
        CONTEXT,
      ),
    ).toMatchObject({ call: { title: "Q4 launch readiness" } });
    expect(
      streamRow(
        meeting({ post: { title: untitled, aiGeneratedTitle: "Planning the November launch" } }),
        CONTEXT,
      ),
    ).toMatchObject({ call: { title: "Planning the November launch" } });
    expect(
      streamRow(
        meeting({ title: "Weekly sync", post: { title: untitled, aiGeneratedTitle: null } }),
        CONTEXT,
      ),
    ).toMatchObject({ call: { title: "Weekly sync" } });
    expect(
      streamRow(meeting({ post: { title: untitled, aiGeneratedTitle: null } }), CONTEXT),
    ).toMatchObject({ call: { title: null } });
  });

  const endedRoom = (participants: ReadonlyArray<CallParticipantSource>): StreamSource => ({
    id: "entry-room",
    kind: "call",
    createdAt: AT,
    call: {
      id: "call-room",
      postId: "post-call",
      title: null,
      status: "ended",
      scheduledFor: null,
      startedAt: AT,
      durationSeconds: 1800,
      endReason: "roomFinished",
      processingStatus: "ready",
      origin: "room",
      liveHeadline: null,
      summary: null,
      createdById: memberIdOf("kai"),
      createdBy: memberRow(KAI),
      participants,
    },
  });
  const voice = (index: number, overrides: Partial<CallParticipantSource> = {}) => ({
    id: `voice-${index}`,
    kind: "voice" as const,
    memberId: null,
    personId: null,
    deviceParticipantId: "device-kai",
    firstJoinedAt: null,
    voiceResolution: "pending" as const,
    ...overrides,
  });
  const roomDevice = {
    id: "device-kai",
    kind: "member" as const,
    memberId: memberIdOf("kai"),
    firstJoinedAt: AT,
  };

  it("counts the voices still waiting for a name only for someone who joined the meeting", () => {
    const voices = [
      voice(0, { voiceResolution: "pending" }),
      voice(1, { voiceResolution: "unknown" }),
      voice(2, { voiceResolution: "auto", personId: "person-sam" }),
      voice(3, { voiceResolution: "labeled", memberId: memberIdOf("kai") }),
    ];
    const viewer = { id: "participant-theo", kind: "member" as const, memberId: CONTEXT.viewerId };

    expect(
      streamRow(endedRoom([roomDevice, { ...viewer, firstJoinedAt: AT }, ...voices]), CONTEXT),
    ).toMatchObject({ call: { unnamedVoices: 2 } });
    expect(streamRow(endedRoom([roomDevice, ...voices]), CONTEXT)).toMatchObject({
      call: { unnamedVoices: 0 },
    });
    expect(
      streamRow(endedRoom([roomDevice, { ...viewer, firstJoinedAt: null }, ...voices]), CONTEXT),
    ).toMatchObject({ call: { unnamedVoices: 0 } });
  });

  it("waits for the written recap before counting voices that need names", () => {
    const viewer = {
      id: "participant-theo",
      kind: "member" as const,
      memberId: CONTEXT.viewerId,
      firstJoinedAt: AT,
    };
    const entry = endedRoom([roomDevice, viewer, voice(0), voice(1)]);
    const withStatus = (
      processingStatus: "transcribing" | "summarizing" | "ready",
    ): StreamSource => ({
      ...entry,
      call: entry.call && { ...entry.call, processingStatus },
    });

    expect(streamRow(withStatus("transcribing"), CONTEXT)).toMatchObject({
      call: { unnamedVoices: 0 },
    });
    expect(streamRow(withStatus("summarizing"), CONTEXT)).toMatchObject({
      call: { unnamedVoices: 0 },
    });
    expect(streamRow(withStatus("ready"), CONTEXT)).toMatchObject({
      call: { unnamedVoices: 2 },
    });
  });

  it("counts the people in a room meeting by its voices, not the device that heard them", () => {
    const voices = [
      voice(0, { memberId: memberIdOf("kai"), voiceResolution: "auto" }),
      voice(1),
      voice(2, { voiceResolution: "unknown" }),
      voice(3, { personId: "person-sam", voiceResolution: "confirmed" }),
    ];

    expect(streamRow(endedRoom([roomDevice, ...voices]), CONTEXT)).toMatchObject({
      call: { participantCount: 4 },
    });
  });

  it("counts a remote member once alongside the room's voices and leaves agents out", () => {
    const remote = {
      id: "participant-theo",
      kind: "member" as const,
      memberId: CONTEXT.viewerId,
      firstJoinedAt: AT,
    };
    const agent = { id: "participant-agent", kind: "agent" as const, memberId: null };
    const voices = [
      voice(0),
      voice(1),
      voice(2, { memberId: CONTEXT.viewerId, voiceResolution: "labeled" }),
    ];

    expect(streamRow(endedRoom([roomDevice, remote, agent, ...voices]), CONTEXT)).toMatchObject({
      call: { participantCount: 3 },
    });
    expect(streamRow(endedRoom([roomDevice, remote, agent]), CONTEXT)).toMatchObject({
      call: { participantCount: 2 },
    });
  });

  it("tells a scheduled call nobody joined apart from one that was cancelled", () => {
    const planned = (endReason: "neverJoined" | null): StreamSource => ({
      id: "entry-call",
      kind: "call",
      createdAt: AT,
      call: {
        id: "call-1",
        postId: "post-call",
        title: null,
        status: "cancelled",
        scheduledFor: AT,
        startedAt: null,
        durationSeconds: 0,
        endReason,
        processingStatus: "pending",
        origin: "call",
        liveHeadline: null,
        summary: null,
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [],
      },
    });

    expect(streamRow(planned("neverJoined"), CONTEXT)).toMatchObject({
      call: { status: "cancelled", nobodyJoined: true },
    });
    expect(streamRow(planned(null), CONTEXT)).toMatchObject({
      call: { status: "cancelled", nobodyJoined: false },
    });
  });

  it("drops a call entry whose call has no conversation", () => {
    const entry: StreamSource = {
      id: "entry-dm-call",
      kind: "call",
      createdAt: AT,
      call: {
        id: "call-dm",
        postId: null,
        title: null,
        status: "ended",
        scheduledFor: null,
        startedAt: AT,
        durationSeconds: 60,
        endReason: "roomFinished",
        processingStatus: "ready",
        origin: "call",
        liveHeadline: null,
        summary: null,
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [{ id: "participant-kai" }, { id: "participant-theo" }],
      },
    };

    expect(streamRow(entry, CONTEXT)).toBeNull();
  });

  it("splits the anchor card's combined members into waiting on and repliers", () => {
    const member = (person: FixturePerson, waitingOn: boolean) => ({
      memberId: memberIdOf(person.id),
      participant: true,
      waitingOn,
      member: memberRow(person),
    });
    const ada: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };
    const anchorCard = { ...card(), members: [member(THEO, true), member(ada, false)] };
    const row = streamRow(
      {
        id: "entry-anchor-2",
        kind: "conversation",
        createdAt: AT,
        post: {
          id: anchorCard.id,
          content: { type: "doc", content: [] },
          ...postCountsFixture({ id: anchorCard.id, commentCount: 4 }),
          authorId: memberIdOf("kai"),
          card: anchorCard,
          reactions: [],
        },
      },
      CONTEXT,
    );

    expect(
      row?.kind === "anchor" && row.conversation.status.waitingOn.map((p) => p.shortName),
    ).toStrictEqual(["Theo"]);
    expect(row?.kind === "anchor" && row.repliers.map(({ shortName }) => shortName)).toStrictEqual([
      "Theo",
      "Ada",
    ]);
  });

  it("drops an entry whose row the viewer can't see", () => {
    expect(streamRows([{ id: "entry-x", kind: "message", createdAt: AT }], CONTEXT)).toStrictEqual(
      [],
    );
  });

  it("counts an anchor's replies from its counts row, falling back to the legacy column", () => {
    const anchorCard = card();
    const anchor = (counts: PostCountsSource): StreamSource => ({
      id: "entry-anchor-counted",
      kind: "conversation",
      createdAt: AT,
      post: {
        id: anchorCard.id,
        content: { type: "doc", content: [] },
        ...counts,
        authorId: memberIdOf("kai"),
        card: anchorCard,
        reactions: [],
      },
    });

    expect(
      streamRow(anchor(postCountsFixture({ id: anchorCard.id, commentCount: 7 })), CONTEXT),
    ).toMatchObject({
      replyCount: 7,
    });
    expect(
      streamRow(
        anchor({
          ...postCountsFixture({ id: anchorCard.id, commentCount: 7 }),
          legacyCommentCount: 3,
          counts: null,
        }),
        CONTEXT,
      ),
    ).toMatchObject({ replyCount: 3 });
  });

  it("accepts the real stream rows and card reads", () => {
    expectTypeOf<CircleChatStreamRow>().toExtend<StreamSource>();
    expectTypeOf<CircleChatStreamCardRow>().toExtend<StreamCardSource>();
    expectTypeOf<CircleChatRelatedCardRow>().toExtend<ProactiveRelatedSource>();
  });
});
