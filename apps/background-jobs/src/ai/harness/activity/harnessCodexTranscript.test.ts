import type { CodexChildState } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Array, Effect, Option, Schema } from "effect";
import { loadRawValues } from "./activityTestFixtures";
import {
  advanceCodexChild,
  applyCodexSnapshot,
  codexChildParts,
  lastCodexReply,
  newCodexChild,
  withStoredCodexParts,
} from "./harnessCodexTranscript";

const ChildEvent = Schema.Struct({
  type: Schema.Literal("reintersect_codex_child"),
  method: Schema.String,
  params: Schema.Unknown,
});

const SnapshotEvent = Schema.Struct({
  type: Schema.Literal("reintersect_codex_child_snapshot"),
  turns: Schema.Array(Schema.Unknown),
});

interface ChildEventInput {
  readonly method: string;
  readonly params: unknown;
}

const advance = (codex: CodexChildState, event: ChildEventInput) =>
  Option.match(advanceCodexChild(codex, event), {
    onNone: () => codex,
    onSome: (advanced) => advanced.codex,
  });

const replay = (events: ReadonlyArray<ChildEventInput>) =>
  Array.reduce(events, newCodexChild(true), advance);

const turnStarted = (turnId: string) => ({
  method: "turn/started",
  params: { threadId: "child-1", turn: { id: turnId, items: [], status: "inProgress" } },
});

const itemEvent = (method: string, turnId: string, item: Record<string, unknown>) => ({
  method,
  params: { threadId: "child-1", turnId, item },
});

const userMessage = (id: string, text: string) => ({
  type: "userMessage",
  id,
  clientId: null,
  content: [{ type: "text", text, text_elements: [] }],
});

const agentMessage = (id: string, text: string) => ({ type: "agentMessage", id, text });

const delta = (method: string, fields: Record<string, unknown>) => ({
  method,
  params: { threadId: "child-1", turnId: "turn-1", itemId: "msg-1", ...fields },
});

const fixtureEvents = Effect.map(loadRawValues("codexSubagent"), (rawValues) => ({
  events: Array.filterMap(rawValues, (value) => Schema.decodeUnknownOption(ChildEvent)(value)),
  snapshots: Array.filterMap(rawValues, (value) =>
    Schema.decodeUnknownOption(SnapshotEvent)(value),
  ),
}));

describe("Codex child transcripts", () => {
  it.effect("writes the captured child's turns with the main agent's messages first", () =>
    Effect.gen(function* () {
      const { events } = yield* fixtureEvents;

      const codex = replay(events);

      expect(codexChildParts(codex)).toStrictEqual([
        mainAgentMessagePart("Reply with the single word pong. Do not run any tools."),
        { type: "step-start" },
        { type: "text", text: "pong", state: "done" },
        mainAgentMessagePart("Now reply with the single word ping. Do not run any tools."),
        { type: "step-start" },
        { type: "text", text: "ping", state: "done" },
      ]);
      expect(lastCodexReply(codex)).toStrictEqual(Option.some("ping"));
    }),
  );

  it.effect("lets the final snapshot stand in for the live turns, the same every time", () =>
    Effect.gen(function* () {
      const { events, snapshots } = yield* fixtureEvents;

      const live = replay(events);
      const [first, last] = snapshots;

      if (first === undefined || last === undefined)
        throw new Error("The fixture has no snapshots");

      const partial = applyCodexSnapshot(live, first.turns);
      const settled = applyCodexSnapshot(live, last.turns);

      expect(partial.turns.map(({ id }) => id)).toStrictEqual([
        "01a1121a-d651-7391-8bd0-4c393f1cb0a7",
      ]);
      expect(codexChildParts(partial)).toStrictEqual(codexChildParts(live));
      expect(settled.turns).toStrictEqual([]);
      expect(codexChildParts(settled)).toStrictEqual(codexChildParts(live));
      expect(codexChildParts(applyCodexSnapshot(settled, last.turns))).toStrictEqual(
        codexChildParts(settled),
      );
    }),
  );

  it("replaces what the live stream saw with the snapshot's authoritative items", () => {
    const live = replay([
      turnStarted("turn-1"),
      itemEvent("item/completed", "turn-1", userMessage("user-1", "Count the files.")),
      itemEvent("item/completed", "turn-1", agentMessage("msg-1", "Counting…")),
    ]);
    const settled = applyCodexSnapshot(live, [
      {
        id: "turn-1",
        items: [
          userMessage("user-1", "Count the files."),
          { type: "reasoning", id: "rs-1", summary: ["**Listing**"], content: [] },
          agentMessage("msg-1", "There are 3."),
          { type: "imageView", id: "img-1", path: "/tmp/a.png" },
        ],
      },
      { id: "broken" },
    ]);

    expect(codexChildParts(settled)).toStrictEqual([
      mainAgentMessagePart("Count the files."),
      { type: "step-start" },
      { type: "reasoning", text: "**Listing**", state: "done" },
      { type: "text", text: "There are 3.", state: "done" },
    ]);
  });

  it("streams text and reasoning deltas until the item completes", () => {
    const streaming = replay([
      turnStarted("turn-1"),
      itemEvent("item/started", "turn-1", agentMessage("msg-1", "")),
      delta("item/agentMessage/delta", { delta: "Thr" }),
      delta("item/agentMessage/delta", { delta: "ee" }),
      delta("item/reasoning/summaryTextDelta", { itemId: "rs-1", delta: "**A**", summaryIndex: 0 }),
      delta("item/reasoning/summaryTextDelta", { itemId: "rs-1", delta: "**B**", summaryIndex: 1 }),
    ]);
    const done = advance(
      streaming,
      itemEvent("item/completed", "turn-1", agentMessage("msg-1", "Three.")),
    );

    expect(codexChildParts(streaming)).toStrictEqual([
      { type: "step-start" },
      { type: "text", text: "Three", state: "streaming" },
      { type: "reasoning", text: "**A**\n\n**B**", state: "streaming" },
    ]);
    expect(codexChildParts(done)).toMatchObject([
      { type: "step-start" },
      { type: "text", text: "Three.", state: "done" },
      { type: "reasoning", state: "streaming" },
    ]);
    expect(
      codexChildParts(advance(done, delta("item/agentMessage/delta", { delta: " late" }))),
    ).toStrictEqual(codexChildParts(done));
  });

  it("reports a change only when the parts someone sees change", () => {
    const started = replay([turnStarted("turn-1")]);
    const changed = (event: ChildEventInput) =>
      Option.map(advanceCodexChild(started, event), (advanced) => advanced.changed);

    expect(changed(turnStarted("turn-2"))).toStrictEqual(Option.some(false));
    expect(changed(itemEvent("item/started", "turn-1", agentMessage("msg-1", "")))).toStrictEqual(
      Option.some(false),
    );
    expect(
      changed(itemEvent("item/completed", "turn-1", agentMessage("msg-1", "Hi."))),
    ).toStrictEqual(Option.some(true));
    expect(changed({ method: "turn/completed", params: {} })).toStrictEqual(Option.none());
    expect(
      changed(itemEvent("item/completed", "turn-1", { type: "sleep", id: "z" })),
    ).toStrictEqual(Option.none());
  });

  it("keeps a continued child's stored parts ahead of its new turns until a snapshot lands", () => {
    const stored = [mainAgentMessagePart("Earlier."), { type: "step-start" as const }];
    const live = replay([
      turnStarted("turn-2"),
      itemEvent("item/completed", "turn-2", userMessage("user-2", "Again.")),
    ]);
    const continued = withStoredCodexParts(live, stored);
    const snapshotted = applyCodexSnapshot(live, []);

    expect(codexChildParts(continued)).toStrictEqual([...stored, mainAgentMessagePart("Again.")]);
    expect(withStoredCodexParts(snapshotted, stored)).toStrictEqual(snapshotted);
  });
});
