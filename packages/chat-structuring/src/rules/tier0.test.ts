import type { ChatMessage, ConversationCard } from "#contract/index";
import type { LabelledContext, MessageAnchor, MessageLabel, Tier0Options } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { tier0 } from "./tier0.ts";

const at = (seconds: number) => new Date(Date.UTC(2026, 9, 5, 9, 0, seconds)).toISOString();

const message = (overrides: Partial<ChatMessage>): ChatMessage => ({
  id: "t1",
  authorId: "kai",
  authorKind: "member",
  createdAt: at(30),
  text: "the bounce rate is back to normal",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...overrides,
});

const card = (id: string, references: ReadonlyArray<string> = []): ConversationCard => ({
  id,
  title: id,
  line: "",
  status: "discussing",
  explicit: false,
  participants: [],
  openQuestions: [],
  waitingOn: [],
  references,
  lastMessages: [],
  messageCount: 1,
  lastActivityAt: at(0),
});

const label = (conversation: string, provisional = false): MessageLabel => ({
  conversation,
  confidence: 0.9,
  provisional,
});

interface ContextOptions {
  readonly recent?: ReadonlyArray<ChatMessage>;
  readonly labels?: ReadonlyArray<readonly [string, MessageLabel]>;
  readonly anchors?: ReadonlyArray<readonly [string, MessageAnchor]>;
}

const context = ({ recent = [], labels = [], anchors = [] }: ContextOptions): LabelledContext => ({
  recent,
  labels: new Map(labels),
  anchors: new Map(anchors),
});

const run = (options: Partial<Tier0Options> & Pick<Tier0Options, "message">) =>
  tier0({ liveCards: [], context: context({}), ...options });

const ruleOf = (options: Partial<Tier0Options> & Pick<Tier0Options, "message">) =>
  Option.map(run(options), ({ source, conversation, confidence, provisional, pinned }) => ({
    source,
    conversation,
    confidence,
    provisional,
    pinned,
  }));

describe("tier 0", () => {
  it("pins a pane reply to its conversation", () => {
    expect(
      ruleOf({
        message: message({ id: "p1" }),
        context: context({ anchors: [["p1", { _tag: "Pane", conversation: "c2" }]] }),
      }),
    ).toEqual(
      Option.some({
        source: "tier0:pinned",
        conversation: "c2",
        confidence: 1,
        provisional: false,
        pinned: true,
      }),
    );
  });

  it("pins a thread reply to the root's conversation, or opens one for an unfiled root", () => {
    const reply = message({ threadRootId: "r1" });

    expect(
      Option.map(
        run({ message: reply, context: context({ labels: [["r1", label("c5")]] }) }),
        (p) => p.conversation,
      ),
    ).toEqual(Option.some("c5"));
    expect(Option.map(run({ message: reply }), (p) => p.conversation)).toEqual(
      Option.some("new:thread-r1"),
    );
  });

  it("files run and call cards into their own conversation", () => {
    const runCard = run({
      message: message({ id: "rc" }),
      context: context({
        anchors: [["rc", { _tag: "RunCard", runId: "run-1", conversation: Option.some("c7") }]],
      }),
    });
    const callCard = run({
      message: message({ id: "cc" }),
      context: context({ anchors: [["cc", { _tag: "CallCard", callId: "call.9" }]] }),
    });

    expect(Option.map(runCard, (p) => p.conversation)).toEqual(Option.some("c7"));
    expect(Option.map(callCard, (p) => p.conversation)).toEqual(Option.some("new:call-call-9"));
  });

  it("follows an inline reply to a filed parent, keeping its provisional flag", () => {
    const reply = message({ replyToId: "m1" });

    expect(
      ruleOf({ message: reply, context: context({ labels: [["m1", label("c1", true)]] }) }),
    ).toEqual(
      Option.some({
        source: "tier0:inlineReply",
        conversation: "c1",
        confidence: 0.95,
        provisional: true,
        pinned: false,
      }),
    );
  });

  it("does not follow an inline reply to small talk, even a reaction", () => {
    const labels = [["m1", label("smalltalk")]] as const;

    expect(run({ message: message({ replyToId: "m1" }), context: context({ labels }) })).toEqual(
      Option.none(),
    );
    expect(
      run({ message: message({ replyToId: "m1", text: "😂" }), context: context({ labels }) }),
    ).toEqual(Option.none());
  });

  it("files a reference found in exactly one live card", () => {
    const withRef = message({ references: ["github:pr:2084"] });

    expect(
      Option.map(
        run({ message: withRef, liveCards: [card("c1", ["github:pr:2084"]), card("c2")] }),
        (p) => [p.source, p.conversation, p.confidence],
      ),
    ).toEqual(Option.some(["tier0:reference", "c1", 0.9]));
    expect(
      run({
        message: withRef,
        liveCards: [card("c1", ["github:pr:2084"]), card("c2", ["github:pr:2084"])],
      }),
    ).toEqual(Option.none());
  });

  it("anchors only on an exact external key", () => {
    const anchored = (key: string) =>
      Option.map(
        run({
          message: message({ references: [key] }),
          liveCards: [card("c1", [key]), card("c2")],
        }),
        (p) => p.source,
      );

    expect(anchored("github:pr:2084")).toEqual(Option.some("tier0:reference"));
    expect(anchored("linear:REI-412")).toEqual(Option.some("tier0:reference"));
    expect(anchored("url:https://example.com/booking/4417")).toEqual(
      Option.some("tier0:reference"),
    );
  });

  it("never anchors on a Reintersect conversation reference", () => {
    expect(
      run({
        message: message({ references: ["reintersect:conversation:c_8f2"] }),
        liveCards: [card("c1", ["reintersect:conversation:c_8f2"])],
      }),
    ).toEqual(Option.none());
    expect(
      run({
        message: message({ references: ["url:https://app.reintersect.com/circles/x/c_8f2"] }),
        liveCards: [card("c1", ["url:https://app.reintersect.com/circles/x/c_8f2"])],
      }),
    ).toEqual(Option.none());
  });

  it("never anchors on a bare hostname", () => {
    expect(
      run({
        message: message({ references: ["url:https://example.com"] }),
        liveCards: [card("c1", ["url:https://example.com"])],
      }),
    ).toEqual(Option.none());
  });

  it("marks an inline reply as a strong prior the scorer may override to NEW", () => {
    const placed = run({
      message: message({ replyToId: "m1" }),
      context: context({ labels: [["m1", label("c1")]] }),
    });

    expect(Option.map(placed, ({ overridable, pinned }) => ({ overridable, pinned }))).toEqual(
      Option.some({ overridable: true, pinned: false }),
    );
  });

  it("leaves a lone emoji or GIF to the scorer", () => {
    expect(run({ message: message({ text: "👍" }) })).toEqual(Option.none());
    expect(run({ message: message({ text: "", attachments: [{ kind: "gif" }] }) })).toEqual(
      Option.none(),
    );
  });

  it("leaves a quick follow-up by the same author to the scorer", () => {
    const previous = message({ id: "m1", createdAt: at(0), text: "Gmail only so far" });
    const labels = [["m1", label("c3")]] as const;

    expect(
      run({
        message: message({ createdAt: at(40) }),
        context: context({ recent: [previous], labels }),
      }),
    ).toEqual(Option.none());
  });

  it("lets a late, questioning or newly referencing follow-up through", () => {
    const previous = message({ id: "m1", createdAt: at(0) });
    const labelled = context({ recent: [previous], labels: [["m1", label("c3")]] });

    expect(run({ message: message({ createdAt: at(75) }), context: labelled })).toEqual(
      Option.none(),
    );
    expect(
      run({ message: message({ text: "is gmail still bouncing?" }), context: labelled }),
    ).toEqual(Option.none());
    expect(run({ message: message({ references: ["linear:REI-9"] }), context: labelled })).toEqual(
      Option.none(),
    );
  });

  it("treats a short greeting or thanks as provisional small talk", () => {
    expect(Option.map(run({ message: message({ text: "morning all" }) }), (p) => p.source)).toEqual(
      Option.some("tier0:greeting"),
    );
    expect(
      Option.map(run({ message: message({ text: "thanks!" }) }), (p) => p.provisional),
    ).toEqual(Option.some(true));
    expect(run({ message: message({ text: "morning, did the deploy finish?" }) })).toEqual(
      Option.none(),
    );
  });

  it("skips the provisional rules in firm mode", () => {
    expect(run({ message: message({ text: "morning all" }), mode: "firm" })).toEqual(Option.none());
  });

  it("applies rules in order: an inline reply beats a reference", () => {
    const reply = message({ replyToId: "m1", references: ["github:pr:1"] });

    expect(
      Option.map(
        run({
          message: reply,
          liveCards: [card("c9", ["github:pr:1"])],
          context: context({ labels: [["m1", label("c1")]] }),
        }),
        (p) => p.conversation,
      ),
    ).toEqual(Option.some("c1"));
  });
});
