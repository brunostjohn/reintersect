import type { DraftResolver } from "./draft.ts";
import { Array, HashMap, Option } from "effect";
import { describe, expect, it } from "vitest";
import { SMALLTALK } from "#contract/index";
import { corpusById } from "#corpus/index";
import { scriptMessages } from "#script/index";
import { foldStructuringDraft, isEmptyDraft } from "./draft.ts";
import { fakeStructure, labelsAt } from "./structurer.ts";

const LAUNCH = Option.getOrThrow(corpusById("launch-week-tangle"));

const STUCK = Option.getOrThrow(corpusById("stuck-agreed"));

const resolver = (overrides: Partial<DraftResolver> = {}): DraftResolver => ({
  sent: (messageId) => Option.some(`c-${messageId}`),
  filedOnSend: () => false,
  person: (personId) => Option.some(`m-${personId}`),
  conversationId: (key) => `p-${key}`,
  changeId: (event) => `x-${event.conversation}-${event.atMs}`,
  evidenceAt: (event) => event.atMs,
  agreedScore: () => 0.75,
  ...overrides,
});

const fold = (events: ReturnType<typeof fakeStructure>, overrides: Partial<DraftResolver> = {}) =>
  foldStructuringDraft({
    events,
    resolver: resolver(overrides),
    conversations: HashMap.empty(),
    revisions: HashMap.empty(),
  });

describe("foldStructuringDraft", () => {
  it("defines every gold conversation once and places every message", () => {
    const events = fakeStructure(LAUNCH, 1);
    const draft = fold(events);
    const keys = Array.dedupe(
      Array.filterMap(scriptMessages(LAUNCH), ({ gold }) =>
        gold === SMALLTALK ? Option.none() : Option.some(gold),
      ),
    );

    expect(Array.map(draft.newConversations, ({ key }) => key).sort()).toEqual([...keys].sort());
    expect(draft.newConversations.every(({ titleText }) => titleText === "")).toBe(true);

    const finalLabels = labelsAt(events, Number.POSITIVE_INFINITY);
    const lastPlacement = new Map(
      Array.map(draft.placements, ({ messageId, conversation }) => [messageId, conversation]),
    );

    for (const [messageId, label] of finalLabels) {
      expect(lastPlacement.get(`c-${messageId}`)).toBe(
        label === SMALLTALK ? SMALLTALK : `new:${label}`,
      );
    }
  });

  it("targets known conversations by post id instead of creating them again", () => {
    const events = fakeStructure(LAUNCH, 1);
    const first = fold(events);
    const second = foldStructuringDraft({
      events,
      resolver: resolver(),
      conversations: first.conversations,
      revisions: first.revisions,
    });

    expect(second.newConversations).toEqual([]);
    expect(
      Array.every(second.placements, ({ conversation }) => !conversation.startsWith("new:")),
    ).toBe(true);
    expect(Array.map(second.cardUpdates, ({ revision }) => revision)).not.toContain(1);
  });

  it("skips explicit passes for messages already filed on send", () => {
    const events = fakeStructure(LAUNCH, 1);
    const explicit = Array.filterMap(events, (event) =>
      event.kind === "filed" && event.pass === "explicit"
        ? Option.some(event.messageId)
        : Option.none(),
    );
    const draft = fold(events, { filedOnSend: (messageId) => explicit.includes(messageId) });
    const placed = Array.map(draft.placements, ({ messageId }) => messageId);

    for (const messageId of explicit) {
      expect(placed).not.toContain(`c-${messageId}`);
    }
  });

  it("drops unsent messages and unknown people", () => {
    const events = fakeStructure(STUCK, 3);
    const draft = fold(events, {
      sent: (messageId) =>
        messageId.endsWith("1") ? Option.none() : Option.some(`c-${messageId}`),
      person: (personId) => (personId === "kai" ? Option.none() : Option.some(`m-${personId}`)),
    });

    expect(Array.some(draft.placements, ({ messageId }) => messageId.endsWith("1"))).toBe(false);
    expect(
      Array.some(draft.phaseChanges, ({ waitingOnMemberIds }) =>
        waitingOnMemberIds.includes("m-kai"),
      ),
    ).toBe(false);
  });

  it("records statuses, lines and Agreed with the resolver's evidence time and score", () => {
    const events = fakeStructure(STUCK, 3);
    const draft = fold(events);
    const statuses = Array.filter(events, (event) => event.kind === "status");
    const agreed = Array.filter(
      draft.cardUpdates,
      (update) => update.agreedStatement !== undefined,
    );

    expect(draft.phaseChanges.length).toBe(statuses.length);
    expect(Array.map(draft.phaseChanges, ({ evidenceAt }) => evidenceAt)).toEqual(
      Array.map(statuses, ({ atMs }) => atMs),
    );
    expect(agreed.length).toBeGreaterThan(0);
    expect(agreed.every(({ agreedProposalScore }) => agreedProposalScore === 0.75)).toBe(true);
    expect(agreed.every(({ agreedMessageId }) => agreedMessageId?.startsWith("c-"))).toBe(true);
  });

  it("is empty when no event places, updates or changes anything", () => {
    expect(isEmptyDraft(fold([]))).toBe(true);
    expect(isEmptyDraft(fold(fakeStructure(LAUNCH, 1)))).toBe(false);
  });
});
