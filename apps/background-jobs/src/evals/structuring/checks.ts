import type { MessageAnchor } from "@reintersect/chat-structuring/rules";
import type { ChatScript, ScriptEvent } from "@reintersect/chat-structuring/script";
import type { LabelEntry } from "@reintersect/chat-structuring/simulate";
import type { ChatWorkPhase, StatusEvidence } from "@reintersect/chat-structuring/status";
import { newConversationKey, SMALLTALK } from "@reintersect/chat-structuring/contract";
import {
  exactMatchScore,
  oneToOneScore,
  shenFScore,
  variationOfInformationScore,
} from "@reintersect/chat-structuring/metrics";
import { tier0 } from "@reintersect/chat-structuring/rules";
import {
  chatMessagesAt,
  goldLabels,
  interleave,
  scriptMessages,
  validateScript,
} from "@reintersect/chat-structuring/script";
import { buildCards, CASCADE_SIMULATION } from "@reintersect/chat-structuring/simulate";
import {
  actOver,
  doingEvidence,
  doneEvidence,
  initialStatus,
  replayStatus,
} from "@reintersect/chat-structuring/status";
import { Array, Either, HashSet, Option, pipe, Record } from "effect";

const PARITY_TOLERANCE = 1e-3;

const labels = (entries: Record<string, string>) => new Map(Object.entries(entries));

const KUMMERFELD_FIXTURE = {
  gold: labels({ a: "g1", b: "g1", c: "g1", d: "g2", e: "g2", f: "g3" }),
  predicted: labels({ a: "p1", b: "p1", c: "p2", d: "p2", e: "p2", f: "p3" }),
};

export const metricParity = () => {
  const measured = [
    ["1 - scaled VI", variationOfInformationScore(KUMMERFELD_FIXTURE), 64.4755],
    ["Shen F1", shenFScore(KUMMERFELD_FIXTURE), 83.3333],
    ["one-to-one", oneToOneScore(KUMMERFELD_FIXTURE), 83.3333],
    ["exact match F1", exactMatchScore({ ...KUMMERFELD_FIXTURE, singletons: "exclude" }).f1, 0],
    [
      "exact match F1 with singletons",
      exactMatchScore({ ...KUMMERFELD_FIXTURE, singletons: "include" }).f1,
      33.3333,
    ],
  ] as const;

  return Array.filterMap(measured, ([name, value, expected]) =>
    Math.abs(value - expected) <= PARITY_TOLERANCE
      ? Option.none()
      : Option.some(`${name}: ${value.toFixed(4)}, conversation-eval.py gives ${expected}`),
  );
};

export const interleaveCheck = (scripts: ReadonlyArray<ChatScript>) => {
  const threads = Array.take(
    Array.filter(scripts, ({ circles }) => circles.length === 1),
    3,
  );

  return Array.match(threads, {
    onEmpty: () => ["no single-circle scripts to interleave"],
    onNonEmpty: (nonEmpty) => {
      const build = (seed: number) =>
        interleave({
          id: "validate-interleave",
          title: "Validate interleave",
          description: "Three corpus scripts interleaved into one circle",
          seed,
          startAt: "2026-10-05T09:00:00.000Z",
          circle: { id: "mixed", name: "Mixed", source: "native" },
          threads: nonEmpty,
          smalltalk: { lines: ["morning", "lol", "brb"], count: 6 },
        });
      const first = build(7);

      return [
        ...(JSON.stringify(first) === JSON.stringify(build(7))
          ? []
          : ["the same seed gave two scripts"]),
        ...(JSON.stringify(first) === JSON.stringify(build(8))
          ? ["two seeds gave the same script"]
          : []),
        ...Either.match(validateScript(first), {
          onLeft: ({ issues }) => issues,
          onRight: () => [],
        }),
      ];
    },
  });
};

const goldEntry = (gold: string, atMs: number): LabelEntry => ({
  conversation: Option.some(gold),
  confidence: 1,
  provisional: false,
  pinned: true,
  overridable: false,
  arrivedAtMs: atMs,
});

export const ruleCheck = (script: ChatScript) => {
  const messages = scriptMessages(script);
  const stream = chatMessagesAt(script, Number.POSITIVE_INFINITY);
  const startMs = Date.parse(script.startAt);
  const fires = Array.flatMap(script.circles, ({ id: circleId }) => {
    const own = Array.filter(messages, (message) => message.circleId === circleId);
    const ownStream = Array.filter(stream, ({ id }) =>
      Array.some(own, (message) => message.id === id),
    );

    return Array.filterMap(own, (message, index) => {
      const earlier = Array.take(own, index);
      const entries = new Map(
        Array.map(earlier, ({ id, gold, atMs }) => [id, goldEntry(gold, atMs)] as const),
      );
      const anchors = new Map<string, MessageAnchor>(
        message.pane ? [[message.id, { _tag: "Pane", conversation: message.gold }]] : [],
      );
      const chat = Array.findFirst(ownStream, ({ id }) => id === message.id);
      const seen = HashSet.fromIterable(Array.map(earlier, ({ gold }) => gold));
      const earlierIds = HashSet.fromIterable(Array.map(earlier, ({ id }) => id));
      const recent = Array.filter(ownStream, ({ id }) => HashSet.has(earlierIds, id));

      return Option.flatMap(chat, (current) =>
        Option.map(
          tier0({
            message: current,
            liveCards: buildCards({
              messages: recent,
              labels: entries,
              nowMs: startMs + message.atMs,
              liveWindow: CASCADE_SIMULATION.liveWindow,
            }).live,
            context: {
              recent,
              labels: new Map(
                Array.map(
                  earlier,
                  ({ id, gold }) =>
                    [id, { conversation: gold, confidence: 1, provisional: false }] as const,
                ),
              ),
              anchors,
            },
          }),
          (placement) => ({
            rule: placement.source,
            correct:
              placement.conversation === message.gold ||
              (Option.isSome(newConversationKey(placement.conversation)) &&
                !HashSet.has(seen, message.gold)),
          }),
        ),
      );
    });
  });

  return pipe(
    Array.groupBy(fires, ({ rule }) => rule),
    Record.map((group) => ({
      fires: group.length,
      precision: Array.filter(group, ({ correct }) => correct).length / group.length,
    })),
  );
};

const RESOURCE_WORK = {
  open: "started",
  in_progress: "started",
  merged: "succeeded",
  done: "succeeded",
  closed: "failed",
  canceled: "failed",
} as const;

const evidenceFor = (event: ScriptEvent, conversation: string): Option.Option<StatusEvidence> => {
  if (event.kind === "agentRun" && event.conversation === conversation) {
    return Option.some({
      _tag: "Work",
      atMs: event.atMs,
      workId: event.runId,
      source: "agentRun",
      state: event.state,
    });
  }
  if (event.kind === "resource" && event.conversation === conversation) {
    return Option.some({
      _tag: "Work",
      atMs: event.atMs,
      workId: event.reference,
      source: event.resource,
      state: RESOURCE_WORK[event.state],
    });
  }
  if (event.kind === "decision" && event.conversation === conversation) {
    return Option.some({
      _tag: "DecisionPublished",
      atMs: event.atMs,
      decisionId: event.decisionId,
    });
  }
  if (
    event.kind === "correction" &&
    event.correction.action === "status" &&
    event.correction.conversation === conversation
  ) {
    return Option.some({
      _tag: "Override",
      atMs: event.atMs,
      actorId: event.actorId,
      phase: event.correction.phase,
      waitingOn: event.correction.waitingOn,
    });
  }

  return Option.none();
};

const CHAT_WORK: ReadonlyArray<readonly [ChatWorkPhase, typeof doneEvidence]> = [
  ["done", doneEvidence],
  ["doing", doingEvidence],
];

const everyMessage = () => true;

interface ChatWorkAtOptions {
  readonly script: ChatScript;
  readonly conversation: string;
  readonly atMs: number;
}

const chatWorkAt = ({ script, conversation, atMs }: ChatWorkAtOptions) => {
  const gold = goldLabels(script);
  const acted = actOver(
    Array.filter(chatMessagesAt(script, atMs), ({ id }) => gold.get(id) === conversation),
  );

  return Array.findFirst(CHAT_WORK, ([phase, evidenceOf]) =>
    Option.map(
      evidenceOf(acted, everyMessage),
      ({ messageIds }): StatusEvidence => ({
        _tag: "Inference",
        atMs,
        evidenceAtMs: atMs,
        source: "chat",
        phase,
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: messageIds,
        confidence: 1,
      }),
    ),
  );
};

const EVENT_PHASES: ReadonlyArray<string> = ["decided", "doing", "done"];

export const stateMachineCheck = (script: ChatScript) =>
  Array.filterMap(
    Array.filter(script.expectations.status, ({ phase }) => Array.contains(EVENT_PHASES, phase)),
    ({ atMs, conversation, phase }) => {
      const events = Array.filterMap(script.events, (event) =>
        Option.filter(evidenceFor(event, conversation), (found) => found.atMs <= atMs),
      );
      const evidence = [...events, ...Option.toArray(chatWorkAt({ script, conversation, atMs }))];
      const reached = pipe(
        Array.last(Array.drop(replayStatus(initialStatus(0), evidence), 1)),
        Option.map((state) => state.phase),
      );

      return Option.contains(reached, phase)
        ? Option.none()
        : Option.some(
            `${script.id} ${conversation} at ${atMs}ms: expected ${phase}, machine says ${Option.getOrElse(reached, () => "nothing")}`,
          );
    },
  );

export const coverageOf = (script: ChatScript) => {
  const messages = scriptMessages(script);

  return {
    messages: messages.length,
    conversations: script.conversations.length,
    smalltalkShare:
      messages.length === 0
        ? 0
        : Array.filter(messages, ({ gold }) => gold === SMALLTALK).length / messages.length,
    newTopics: Array.filter(messages, ({ startsNewTopic }) => startsNewTopic === true).length,
  };
};
