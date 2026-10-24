/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type {
  CircleChatRelatedCardRow,
  CircleChatStreamCardRow,
  CircleChatStreamRow,
} from "@reintersect/zero";
import type { HostedBlock, HostedMirror } from "@/components/blocks/host/types";
import type {
  CardDetailSource,
  MessageSource,
  ProactiveRelatedSource,
  StreamCardSource,
  StreamSource,
} from "./rowSources";
import {
  type CardOptions,
  cardLookup,
  cardRow,
  citedRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
  messageEntry,
  messageSource,
  postCountsOf,
  reactionRow,
} from "./chatRowFixtures";
import { filingState, statusChip } from "./rowLabels";
import { paneMessageRow, streamRow, streamRows } from "./rows";

jest.mock("@reintersect/effect/schema", () => jest.requireActual("./jestMocks").effectSchemaMock());
jest.mock("@reintersect/zero/helpers", () => jest.requireActual("./jestMocks").zeroHelpersMock());
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("./jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("./jestMocks").tiptapValidatorsMock(),
);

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
  it("maps a filed message with its author, label, reactions and a missing reply", () => {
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
      { ...CONTEXT, cardOf: cardLookup([card()]) },
    );

    expect(row).toMatchObject({
      kind: "message",
      entryId: "entry-1",
      plainText: "+1 on killing it",
      isGif: false,
      author: { isViewer: true, shortName: "Theo" },
      filing: { kind: "filed", conversationId: "post-typing" },
      conversation: {
        conversationId: "post-typing",
        title: "Typing indicators acting weird",
        href: "/circles/launch/conversation/post-typing",
        status: { phase: "waiting", label: null },
      },
      replyTo: { kind: "unavailable", messageId: "m-gone" },
    });
    expect(row?.kind === "message" && row.reactions.map(({ emoji }) => emoji)).toStrictEqual([
      "👍",
    ]);
  });

  it("labels a filed message only once its conversation's card is read", () => {
    const filed = messageEntry(
      "entry-unread-card",
      messageSource({
        id: "m-5",
        person: KAI,
        text: "pushed the fix",
        createdAt: AT,
        postId: "post-typing",
        filing: "machine",
      }),
    );

    expect(streamRow(filed, CONTEXT)).toMatchObject({
      filing: { kind: "filed", conversationId: "post-typing" },
      conversation: null,
    });
    expect(streamRow(filed, { ...CONTEXT, cardOf: cardLookup([]) })).toMatchObject({
      conversation: null,
    });
    expect(streamRow(filed, { ...CONTEXT, cardOf: cardLookup([card()]) })).toMatchObject({
      conversation: { conversationId: "post-typing", title: "Typing indicators acting weird" },
    });
  });

  it("reads a proactive message's related conversation through its own card", () => {
    const related: ProactiveRelatedSource = {
      id: "post-soc2",
      titleText: "SOC 2 evidence",
      team: { slug: "leadership", name: "Leadership", emoji: "🧭" },
    };
    const proactive = messageEntry("entry-proactive", {
      ...messageSource({
        id: "m-proactive",
        person: KAI,
        text: "This came up before",
        createdAt: AT,
        postId: null,
        filing: "machine",
      }),
      proactive: {
        id: "proactive-1",
        kind: "same_topic",
        citations: [],
        dismissedAt: null,
        feedback: null,
        relatedPostId: "post-soc2",
      },
    });
    const relatedCardOf = (postId: string) => (postId === related.id ? related : undefined);

    expect(streamRow(proactive, { ...CONTEXT, relatedCardOf })).toMatchObject({
      proactive: { related: { postId: "post-soc2", circleName: "Leadership" } },
    });
    expect(streamRow(proactive, CONTEXT)).toMatchObject({ proactive: { related: null } });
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

  it("carries a message's blocks and Connect snapshots so they paint from the row", () => {
    const integrationBlocks = [{ id: "block-1" }] as unknown as ReadonlyArray<HostedBlock>;
    const integrationBlockMirrors = [
      { id: "mirror_1", appSystem: true },
    ] as unknown as ReadonlyArray<HostedMirror>;
    const source = messageSource({
      id: "m-blocks",
      person: KAI,
      text: "Here's the plan",
      createdAt: AT,
      postId: null,
      filing: "pending",
    });

    expect(
      streamRow(
        messageEntry("entry-blocks", { ...source, integrationBlocks, integrationBlockMirrors }),
        CONTEXT,
      ),
    ).toMatchObject({ kind: "message", integrationBlocks, integrationBlockMirrors });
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
        ...postCountsOf(anchorCard.id, 9),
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
          ...postCountsOf(anchorCard.id, 2),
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
        liveHeadline: null,
        summary: { headline: "Pricing lands at 15 a seat" },
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [{}, {}],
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
        liveHeadline: null,
        summary: null,
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [{}, {}],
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
          ...postCountsOf(anchorCard.id, 4),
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

  it("counts an anchor's replies from its counts row, or the legacy column before it has one", () => {
    const anchorCard = card();
    const anchor = (counts: ReturnType<typeof postCountsOf>): StreamSource => ({
      id: "entry-anchor-counts",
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
    const legacy = { ...postCountsOf(anchorCard.id, 0), legacyCommentCount: 6, counts: null };

    expect(streamRow(anchor(postCountsOf(anchorCard.id, 11)), CONTEXT)).toMatchObject({
      kind: "anchor",
      replyCount: 11,
    });
    expect(streamRow(anchor(legacy), CONTEXT)).toMatchObject({ kind: "anchor", replyCount: 6 });
  });

  it("drops an entry whose row the viewer can't see", () => {
    expect(streamRows([{ id: "entry-x", kind: "message", createdAt: AT }], CONTEXT)).toStrictEqual(
      [],
    );
  });

  it("accepts the real stream rows", () => {
    const accepts = (row: CircleChatStreamRow): StreamSource => row;

    expect(accepts).toBeInstanceOf(Function);
  });

  it("accepts the real per-conversation card rows", () => {
    const accepts = {
      streamCard: (row: CircleChatStreamCardRow): StreamCardSource => row,
      relatedCard: (row: CircleChatRelatedCardRow): ProactiveRelatedSource => row,
    };

    expect(Object.keys(accepts)).toHaveLength(2);
  });
});
