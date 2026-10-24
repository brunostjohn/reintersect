import { Array, Duration, HashSet, Option } from "effect";
import { describe, expect, it } from "vitest";
import { SMALLTALK } from "#contract/index";
import {
  type ChatScript,
  chatMessagesAt,
  defineScript,
  goldLabels,
  isEventKind,
  type ScriptEvent,
  scriptMessages,
} from "#script/index";
import {
  actOver,
  doingEvidence,
  doneEvidence,
  initialStatus,
  replayStatus,
  type StatusEvidence,
} from "#status/index";
import {
  ACKS_AND_TURN_TAKING,
  ACTIVE_DRIFT,
  CALL_MID_CONVERSATION,
  CHECKOUT_INCIDENT,
  CORPUS,
  CORRECTION_STORM,
  CUSTOMER_RETURNS,
  corpusById,
  LAUNCH_WEEK_TANGLE,
  LONG_PASTE_AND_GALLERY,
  REOPENED_ACROSS_CIRCLES,
  REOPENED_DECISION,
  ROOM_QUESTIONS,
  RUN_TO_DONE,
  SAME_PEOPLE_NEARBY_TOPICS,
  SAME_TOPIC_TWO_CIRCLES,
  SMALLTALK_FRIDAY,
  STEP_THREE_DROPOFF,
  STUCK_AGREED,
  WAITING_ON_KAI,
} from "./index.ts";

const SIZES = [
  { id: LAUNCH_WEEK_TANGLE.id, source: LAUNCH_WEEK_TANGLE, messages: 80, conversations: 5 },
  { id: ACKS_AND_TURN_TAKING.id, source: ACKS_AND_TURN_TAKING, messages: 60, conversations: 4 },
  { id: RUN_TO_DONE.id, source: RUN_TO_DONE, messages: 50, conversations: 2 },
  {
    id: SAME_PEOPLE_NEARBY_TOPICS.id,
    source: SAME_PEOPLE_NEARBY_TOPICS,
    messages: 113,
    conversations: 5,
  },
  { id: STUCK_AGREED.id, source: STUCK_AGREED, messages: 109, conversations: 5 },
  { id: WAITING_ON_KAI.id, source: WAITING_ON_KAI, messages: 111, conversations: 6 },
  { id: REOPENED_DECISION.id, source: REOPENED_DECISION, messages: 111, conversations: 4 },
  {
    id: SAME_TOPIC_TWO_CIRCLES.id,
    source: SAME_TOPIC_TWO_CIRCLES,
    messages: 116,
    conversations: 7,
  },
  { id: CALL_MID_CONVERSATION.id, source: CALL_MID_CONVERSATION, messages: 112, conversations: 4 },
  { id: SMALLTALK_FRIDAY.id, source: SMALLTALK_FRIDAY, messages: 116, conversations: 2 },
  {
    id: LONG_PASTE_AND_GALLERY.id,
    source: LONG_PASTE_AND_GALLERY,
    messages: 111,
    conversations: 4,
  },
  { id: CORRECTION_STORM.id, source: CORRECTION_STORM, messages: 112, conversations: 6 },
  { id: ROOM_QUESTIONS.id, source: ROOM_QUESTIONS, messages: 26, conversations: 3 },
  { id: ACTIVE_DRIFT.id, source: ACTIVE_DRIFT, messages: 98, conversations: 9 },
  { id: CUSTOMER_RETURNS.id, source: CUSTOMER_RETURNS, messages: 70, conversations: 5 },
  { id: STEP_THREE_DROPOFF.id, source: STEP_THREE_DROPOFF, messages: 52, conversations: 7 },
  { id: CHECKOUT_INCIDENT.id, source: CHECKOUT_INCIDENT, messages: 42, conversations: 3 },
  {
    id: REOPENED_ACROSS_CIRCLES.id,
    source: REOPENED_ACROSS_CIRCLES,
    messages: 39,
    conversations: 5,
  },
];

const DAY_MS = Duration.toMillis(Duration.days(1));

const RESOURCE_WORK = {
  open: "started",
  in_progress: "started",
  merged: "succeeded",
  done: "succeeded",
  closed: "failed",
  canceled: "failed",
} as const;

const workOf = (event: ScriptEvent, conversation: string): Option.Option<StatusEvidence> => {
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

  return Option.none();
};

const byId = (id: string) => Option.getOrThrow(corpusById(id));

const longGapResumptions = (script: ChatScript, gapMs: number) => {
  const all = scriptMessages(script);

  return Array.filter(all, (message, index) => {
    const previous = Array.findLast(
      Array.take(all, index),
      (earlier) => message.gold !== SMALLTALK && earlier.gold === message.gold,
    );

    return Option.exists(previous, (earlier) => message.atMs - earlier.atMs >= gapMs);
  });
};

describe("corpus", () => {
  it.each(SIZES)("$id decodes and validates", ({ source, messages, conversations }) => {
    const script = defineScript(source);

    expect(scriptMessages(script)).toHaveLength(messages);
    expect(script.conversations).toHaveLength(conversations);
  });

  it.each(CORPUS)("$id gives every conversation gold messages", (script: ChatScript) => {
    const golds = HashSet.fromIterable(goldLabels(script).values());

    expect(Array.filter(script.conversations, ({ key }) => !HashSet.has(golds, key))).toEqual([]);
  });

  it("holds eighteen scripts and about 1,500 messages", () => {
    const total = Array.reduce(CORPUS, 0, (sum, script) => sum + scriptMessages(script).length);

    expect(CORPUS).toHaveLength(18);
    expect(total).toBeGreaterThanOrEqual(1480);
    expect(total).toBeLessThanOrEqual(1580);
  });

  it("finds scripts by id", () => {
    expect(Option.map(corpusById("run-to-done"), ({ title }) => title)).toEqual(
      Option.some("Run, PR merged, Done"),
    );
    expect(corpusById("missing")).toEqual(Option.none());
    expect(HashSet.size(HashSet.fromIterable(Array.map(CORPUS, ({ id }) => id)))).toBe(
      CORPUS.length,
    );
  });

  it("scripts one recheck mistake and one person-fixed mistake in launch week", () => {
    const script = defineScript(LAUNCH_WEEK_TANGLE);

    expect(Array.map(script.mistakes, ({ fixedBy }) => fixedBy).sort()).toEqual([
      "person",
      "recheck",
    ]);
  });

  it("interleaves all five launch conversations inside the first minute", () => {
    const firstMinute = Array.filter(
      scriptMessages(defineScript(LAUNCH_WEEK_TANGLE)),
      ({ atMs, gold }) => atMs <= 60_000 && gold !== "smalltalk",
    );

    expect(HashSet.size(HashSet.fromIterable(Array.map(firstMinute, ({ gold }) => gold)))).toBe(5);
  });

  it("has long-gap resumptions whose gold is the old conversation", () => {
    const resumedAfter = (gapMs: number) =>
      Array.map(
        Array.flatMap(CORPUS, (script) => longGapResumptions(script, gapMs)),
        ({ id }) => id,
      );

    expect(resumedAfter(2 * DAY_MS)).toContain("k098");
    expect(resumedAfter(20 * 3_600_000)).toEqual(expect.arrayContaining(["k098", "d086"]));
  });
});

describe("corpus coverage", () => {
  it("moves a reply that changes topic out of its parent's conversation", () => {
    const drifts = Array.flatMap(CORPUS, (script) => {
      const gold = goldLabels(script);
      const messages = scriptMessages(script);
      const opens = (id: string, key: string) =>
        Option.exists(
          Array.findFirst(messages, ({ gold: own }) => own === key),
          (first) => first.id === id,
        );

      return Array.filter(
        messages,
        ({ startsNewTopic, replyToId }) => startsNewTopic === true && replyToId !== undefined,
      ).map(({ id, gold: own, replyToId }) => ({
        id,
        own,
        parent: gold.get(replyToId ?? ""),
        opens: opens(id, own),
      }));
    });

    expect(drifts.length).toBeGreaterThanOrEqual(5);
    expect(Array.every(drifts, ({ own, parent }) => own !== parent)).toBe(true);
    expect(Array.filter(drifts, ({ opens }) => opens).length).toBeGreaterThanOrEqual(4);
  });

  it("keeps the same four people in every nearby-topic conversation", () => {
    const script = byId("same-people-nearby-topics");
    const authorsOf = (key: string) =>
      HashSet.fromIterable(
        Array.map(
          Array.filter(scriptMessages(script), ({ gold }) => gold === key),
          ({ authorId }) => authorId,
        ),
      );

    const nearby = Array.filter(
      script.conversations,
      (conversation) => conversation.key !== "bramble-sso",
    );

    for (const { key } of nearby) {
      expect(HashSet.size(authorsOf(key))).toBeGreaterThanOrEqual(3);
    }
  });

  it("lets an Agreed item sit untouched for days before the stuck nudge", () => {
    const script = byId("stuck-agreed");
    const [agreed] = script.expectations.agreed;
    const speaks = Array.filter(
      script.expectations.proactive,
      ({ case: kind, speak }) => kind === "stuck" && speak,
    );

    expect(Array.map(speaks, ({ atMs }) => atMs - (agreed?.atMs ?? 0) >= 2 * DAY_MS)).toEqual([
      true,
    ]);
  });

  it("leaves a question to Kai unanswered for hours, then answered by Kai", () => {
    const script = byId("waiting-on-kai");
    const messages = scriptMessages(script);
    const answer = Array.findFirst(messages, ({ id }) => id === "w082");
    const question = Array.findFirst(messages, ({ id }) => id === "w006");

    expect(Option.map(answer, ({ authorId, replyToId }) => [authorId, replyToId])).toEqual(
      Option.some(["kai", "w006"]),
    );
    expect(
      Option.all([answer, question]).pipe(Option.map(([a, q]) => a.atMs - q.atMs >= 3_600_000)),
    ).toEqual(Option.some(true));
  });

  it("asks the room, pings a person and mentions anyone without asking", () => {
    const script = byId("room-questions");
    const waits = Array.filter(script.expectations.status, ({ phase }) => phase === "waiting");

    expect(Array.map(waits, ({ waitingOn }) => waitingOn)).toEqual([[], ["kai"], ["kai"], [], []]);
  });

  it("publishes a Decision and reopens it days later", () => {
    const script = byId("reopened-decision");
    const decisions = Array.filter(script.events, isEventKind("decision"));
    const reopens = Array.filter(
      script.expectations.proactive,
      ({ case: kind, speak }) => kind === "reopens" && speak,
    );

    expect(decisions).toHaveLength(1);
    expect(Array.map(reopens, ({ atMs }) => atMs - (decisions[0]?.atMs ?? 0) >= DAY_MS)).toEqual([
      true,
    ]);
  });

  it("puts the same topic in a public and a private circle", () => {
    const script = byId("same-topic-two-circles");
    const circlesWithMessages = HashSet.fromIterable(
      Array.map(scriptMessages(script), ({ circleId }) => circleId),
    );
    const sameTopic = Array.filter(
      script.expectations.proactive,
      ({ case: kind }) => kind === "same_topic",
    );

    expect(script.circles).toHaveLength(2);
    expect(HashSet.size(circlesWithMessages)).toBe(2);
    expect(sameTopic.length).toBeGreaterThanOrEqual(2);
    expect(Array.some(script.circles, ({ name }) => name.includes("private"))).toBe(true);
  });

  it("ends a call with topics for existing and new conversations, one agreed", () => {
    const script = byId("call-mid-conversation");
    const ended = Array.filter(
      Array.filter(script.events, isEventKind("call")),
      ({ state }) => state === "ended",
    );
    const topics = Array.flatMap(ended, (call) => call.topics);
    const callEnd = ended[0]?.atMs ?? 0;
    const firstMessageOf = (key: string) =>
      Array.findFirst(scriptMessages(script), ({ gold }) => gold === key);
    const startedAfterCall = Array.filter(topics, ({ conversation }) =>
      Option.exists(firstMessageOf(conversation), ({ atMs }) => atMs > callEnd),
    );

    expect(topics.length).toBeGreaterThanOrEqual(3);
    expect(Array.filter(topics, ({ agreed }) => agreed)).toHaveLength(1);
    expect(startedAfterCall.length).toBeGreaterThanOrEqual(1);
    expect(topics.length - startedAfterCall.length).toBeGreaterThanOrEqual(2);
  });

  it("is mostly small talk on Friday, with two real threads", () => {
    const script = byId("smalltalk-friday");
    const messages = scriptMessages(script);
    const share = Array.filter(messages, ({ gold }) => gold === SMALLTALK).length / messages.length;

    expect(share).toBeGreaterThanOrEqual(0.55);
    expect(script.conversations).toHaveLength(2);
  });

  it("carries attachments of every kind, a gallery and a long paste", () => {
    const messages = scriptMessages(byId("long-paste-and-gallery"));
    const kinds = HashSet.fromIterable(
      Array.flatMap(messages, ({ attachments }) => Array.map(attachments, ({ kind }) => kind)),
    );
    const galleries = Array.filter(
      messages,
      ({ attachments }) => Array.filter(attachments, ({ kind }) => kind === "image").length >= 3,
    );

    expect(Array.fromIterable(kinds).sort()).toEqual(["doc", "file", "gif", "image", "video"]);
    expect(galleries.length).toBeGreaterThanOrEqual(1);
    expect(Array.some(messages, ({ text }) => text.length >= 700)).toBe(true);
  });

  it("splits new topics out of a busy conversation and resumes an old one in other words", () => {
    const script = byId("active-drift");
    const gold = goldLabels(script);
    const busy = Array.filter(scriptMessages(script), ({ gold: key }) => key === "pricing-debate");
    const resumed = Array.map(longGapResumptions(script, 20 * 60_000), ({ id }) => id);

    expect(busy.length).toBeGreaterThanOrEqual(30);
    expect(Array.map(["x022", "x031", "x035", "x054", "x060"], (id) => gold.get(id))).toEqual([
      "assistant-vs-runs",
      "ios-keyboard",
      "android-uploads",
      "recap-idea",
      "reseller-notes",
    ]);
    expect(Array.map(["x045", "x046", "x049", "x050", "x051"], (id) => gold.get(id))).toEqual([
      SMALLTALK,
      SMALLTALK,
      "thumbnail-fix",
      "thumbnail-fix",
      "thumbnail-fix",
    ]);
    expect(resumed).toContain("x079");
  });

  it("welcomes a new member and resumes a quiet customer by its contact's name", () => {
    const script = byId("customer-returns");
    const gold = goldLabels(script);
    const welcome = Array.filter(
      scriptMessages(script),
      ({ gold: key }) => key === "welcome-signe",
    );
    const resumed = Array.map(longGapResumptions(script, 3 * 3_600_000), ({ id }) => id);

    expect(welcome.length).toBeGreaterThanOrEqual(4);
    expect(Array.some(welcome, ({ authorId }) => authorId === "signe")).toBe(true);
    expect(resumed).toContain("y052");
    expect(
      Array.map(["y001", "y014", "y016", "y023", "y036", "y044"], (id) => gold.get(id)),
    ).toEqual([SMALLTALK, "quarry-import", SMALLTALK, SMALLTALK, SMALLTALK, SMALLTALK]);
  });

  it("logs a correction of every structural kind in the storm", () => {
    const actions = Array.map(
      Array.filter(byId("correction-storm").events, isEventKind("correction")),
      ({ correction }) => correction.action,
    );

    expect(Array.dedupe(actions).sort()).toEqual(
      expect.arrayContaining(["merge", "move", "rename", "split", "unfile"]),
    );
  });
});

const circleOf = (script: ChatScript, key: string) =>
  Option.map(
    Array.findFirst(script.conversations, (conversation) => conversation.key === key),
    ({ circleId }) => circleId,
  );

const proactiveOf = (script: ChatScript, kind: string) =>
  Array.filter(script.expectations.proactive, ({ case: proactiveCase }) => proactiveCase === kind);

describe("proactive lane coverage", () => {
  it("opens an overlap between two public circles chasing the same drop-off", () => {
    const script = byId("step-three-dropoff");
    const spoken = Array.filter(proactiveOf(script, "overlap"), ({ speak }) => speak);
    const circles = Array.map(spoken, ({ conversation }) =>
      Option.getOrElse(circleOf(script, conversation), () => ""),
    );

    expect(circles).toEqual(["design", "growth", "design", "growth"]);
    expect(Array.some(script.circles, ({ name }) => name.includes("private"))).toBe(false);
    expect(Array.some(proactiveOf(script, "overlap"), ({ speak }) => !speak)).toBe(true);
  });

  it("never opens an overlap into the private Leadership circle", () => {
    const overlaps = proactiveOf(byId("same-topic-two-circles"), "overlap");

    expect(overlaps.length).toBeGreaterThanOrEqual(2);
    expect(Array.every(overlaps, ({ speak }) => !speak)).toBe(true);
  });

  it("triages an incident nobody picks up and stays quiet on a hypothetical outage", () => {
    const script = byId("checkout-incident");
    const triage = proactiveOf(script, "triage");
    const pickedUp = Array.findFirst(scriptMessages(script), ({ id }) => id === "i015");

    expect(Array.map(triage, ({ speak }) => speak)).toEqual([true, false]);
    expect(Option.map(pickedUp, ({ atMs }) => atMs > (triage[0]?.atMs ?? 0))).toEqual(
      Option.some(true),
    );
  });

  it("reopens a Decision from another circle", () => {
    const script = byId("reopened-across-circles");
    const [decision] = Array.filter(script.events, isEventKind("decision"));
    const reopens = Array.filter(proactiveOf(script, "reopens"), ({ speak }) => speak);

    expect(circleOf(script, decision?.conversation ?? "")).toEqual(Option.some("platform"));
    expect(Array.map(reopens, ({ conversation }) => circleOf(script, conversation))).toEqual([
      Option.some("mobile"),
    ]);
  });

  it("asks the room who knows, and stays quiet once someone answers", () => {
    const whoKnows = proactiveOf(byId("room-questions"), "who_knows");

    expect(Array.map(whoKnows, ({ conversation, speak }) => [conversation, speak])).toEqual([
      ["ci-shards", true],
      ["settings-page", false],
    ]);
  });

  it("recalls what a call agreed for someone who missed it", () => {
    const script = byId("call-mid-conversation");
    const ended = Array.filter(
      Array.filter(script.events, isEventKind("call")),
      ({ state }) => state === "ended",
    );
    const recalls = proactiveOf(script, "call_recall");

    expect(Array.map(recalls, ({ speak }) => speak)).toEqual([true, false]);
    expect(
      Array.every(recalls, ({ atMs }) => atMs > (ended[0]?.atMs ?? Number.POSITIVE_INFINITY)),
    ).toBe(true);
  });
});

describe("run to done", () => {
  it("reaches each event-driven expectation through the status machine", () => {
    const script = defineScript(RUN_TO_DONE);
    const evidence = Array.filterMap(script.events, (event) => workOf(event, "invite-limit"));
    const states = Array.drop(replayStatus(initialStatus(0), evidence), 1);
    const expected = Array.filter(
      script.expectations.status,
      ({ conversation, phase }) =>
        conversation === "invite-limit" && (phase === "doing" || phase === "done"),
    );

    expect(expected).toHaveLength(2);

    for (const { atMs, phase } of expected) {
      const reached = Array.findLast(Array.zip(evidence, states), ([work]) => work.atMs <= atMs);

      expect(Option.map(reached, ([, state]) => state.phase)).toEqual(Option.some(phase));
    }
  });
});

describe("done and doing said in chat", () => {
  const CHAT_WORK = [defineScript(ACTIVE_DRIFT), defineScript(CUSTOMER_RETURNS)];

  const barAt = (script: ChatScript, conversation: string, atMs: number) => {
    const gold = goldLabels(script);
    const acted = actOver(
      Array.filter(chatMessagesAt(script, atMs), ({ id }) => gold.get(id) === conversation),
    );
    const everyMessage = () => true;

    if (Option.isSome(doneEvidence(acted, everyMessage))) return "done";
    if (Option.isSome(doingEvidence(acted, everyMessage))) return "doing";

    return "neither";
  };

  it("expects chat Done, chat Doing and their negatives", () => {
    const phases = Array.flatMap(CHAT_WORK, ({ expectations }) =>
      Array.map(expectations.status, ({ phase }) => phase),
    );

    expect(Array.filter(phases, (phase) => phase === "done")).toHaveLength(3);
    expect(Array.filter(phases, (phase) => phase === "doing")).toHaveLength(4);
    expect(Array.filter(phases, (phase) => phase !== "done" && phase !== "doing")).toHaveLength(5);
  });

  it.each(
    Array.flatMap(CHAT_WORK, (script) =>
      Array.map(script.expectations.status, (expectation) => ({ script, ...expectation })),
    ),
  )(
    "$conversation at $atMs ms meets the code bar only when gold says $phase",
    ({ script, conversation, atMs, phase }) => {
      const expected = phase === "done" || phase === "doing" ? phase : "neither";

      expect(barAt(script, conversation, atMs)).toBe(expected);
    },
  );
});
