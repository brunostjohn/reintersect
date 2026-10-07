import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option, Schedule, Schema } from "effect";
import { replayFixture } from "./activityTestFixtures";
import { harnessRecorderFor, seedHarnessConversation, subagentOf } from "./subagentTestFixtures";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const SPAWN_CALL = "exec-7cf3f880-815a-4665-a20b-4de24e6cc78e";

const CHILD_THREAD = "01a1121a-ca7e-74d0-95c3-f319b8839475";

const PONG_PROMPT = "Reply with the single word pong. Do not run any tools.";

const PING_PROMPT = "Now reply with the single word ping. Do not run any tools.";

const THREAD_A = "019a0000-0000-7000-8000-00000000000a";

const THREAD_B = "019a0000-0000-7000-8000-00000000000b";

const SECRET = "sk-secret-value";

class TranscriptBehindError extends Schema.TaggedError<TranscriptBehindError>()(
  "TranscriptBehindError",
  {},
) {}

const seedConversation = seedHarnessConversation("codex");

const recorderFor = (conversationId: string) =>
  harnessRecorderFor({ conversationId, agentKind: "codex" });

const spawned = (toolUseId: string, threadId: string) => ({
  type: "system",
  subtype: "task_started",
  task_id: threadId,
  tool_use_id: toolUseId,
  description: "Count the files",
  task_type: "local_agent",
  is_backgrounded: true,
  session_id: "parent-thread",
});

const notified = (toolUseId: string, threadId: string, summary: string) => ({
  type: "system",
  subtype: "task_notification",
  task_id: threadId,
  tool_use_id: toolUseId,
  status: "completed",
  summary,
  session_id: "parent-thread",
});

const status = (parentToolCallId: string, threadId: string, value: string) => ({
  type: "reintersect_codex_child_status",
  parentToolCallId,
  childThreadId: threadId,
  status: value,
});

const threadEvent =
  (threadId: string) =>
  (parentToolCallId: string, method: string, params: Record<string, unknown>) => ({
    type: "reintersect_codex_child",
    parentToolCallId,
    childThreadId: threadId,
    method,
    params: { threadId, ...params },
  });

const child = threadEvent(CHILD_THREAD);

const userMessage = (id: string, text: string) => ({
  type: "userMessage",
  id,
  clientId: null,
  content: [{ type: "text", text, text_elements: [] }],
});

const agentMessage = (id: string, text: string) => ({ type: "agentMessage", id, text });

const threadTurn =
  (threadId: string) =>
  (parentToolCallId: string, turnId: string, items: ReadonlyArray<unknown>) => {
    const event = threadEvent(threadId);

    return [
      event(parentToolCallId, "turn/started", {
        turn: { id: turnId, items: [], status: "inProgress" },
      }),
      ...items.map((item) => event(parentToolCallId, "item/completed", { turnId, item })),
    ];
  };

const childTurn = threadTurn(CHILD_THREAD);

const threadSnapshot =
  (threadId: string) => (parentToolCallId: string, turns: ReadonlyArray<unknown>) => ({
    type: "reintersect_codex_child_snapshot",
    parentToolCallId,
    childThreadId: threadId,
    turns,
  });

const snapshot = threadSnapshot(CHILD_THREAD);

const FIRST_TURN = [
  userMessage("user-1", "Count the files."),
  agentMessage("msg-1", "There are 3."),
];

const SUBAGENT_TURNS = {
  a: [
    {
      id: "turn-a1",
      items: [
        userMessage("user-a1", "Count the files."),
        agentMessage("msg-a1", "Counting files."),
      ],
    },
    {
      id: "turn-a2",
      items: [
        userMessage("user-a2", "Now the hidden files."),
        agentMessage("msg-a2", "There are 3."),
      ],
    },
  ],
  b: [
    {
      id: "turn-b1",
      items: [
        userMessage("user-b1", "Count the folders."),
        agentMessage("msg-b1", "Counting folders."),
      ],
    },
    {
      id: "turn-b2",
      items: [
        userMessage("user-b2", "Now the empty ones."),
        agentMessage("msg-b2", "There are 2."),
      ],
    },
  ],
};

const printedToken = {
  type: "commandExecution",
  id: "cmd-1",
  command: "gh auth token",
  status: "completed",
  aggregatedOutput: "token ghp_abcdefghijklmnop",
  exitCode: 0,
};

const childConversations = (conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversation.count({ where: { parentId: conversationId } }),
  );

describe("Codex subagent conversations", () => {
  it.scoped("transcribes a Codex subagent into its own conversation and keeps it on messages", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* replayFixture(recorder, "codexSubagent");
      yield* recorder.reconcile({ sandboxAlive: true });

      const subagent = yield* subagentOf(conversationId, SPAWN_CALL);

      expect(yield* childConversations(conversationId)).toBe(1);
      expect(Option.getOrNull(subagent.child)).toMatchObject({
        conversationType: "codex",
        title: PONG_PROMPT,
        assistantMessages: [{ completedAt: expect.any(Date) }],
      });
      expect(subagent).toMatchObject({
        state: "Completed",
        summary: "ping",
        harnessAgentId: CHILD_THREAD,
        parts: ["text", "step-start", "text", "text", "step-start", "text"],
        texts: [PONG_PROMPT, "pong", PING_PROMPT, "ping"],
        fromMainAgent: [PONG_PROMPT, PING_PROMPT],
        completed: true,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scopedLive(
    "writes a running Codex subagent's steps while it works",
    () =>
      Effect.gen(function* () {
        const { id: conversationId } = yield* seedConversation;
        const recorder = yield* recorderFor(conversationId);

        yield* Effect.forEach(
          [
            spawned("spawn-1", CHILD_THREAD),
            status("spawn-1", CHILD_THREAD, "active"),
            ...childTurn("spawn-1", "turn-1", [userMessage("user-1", "Count the files.")]),
            child("spawn-1", "item/agentMessage/delta", {
              turnId: "turn-1",
              itemId: "msg-1",
              delta: "Counting",
            }),
          ],
          recorder.onRaw,
          { discard: true },
        );

        const running = yield* subagentOf(conversationId, "spawn-1").pipe(
          Effect.filterOrFail(
            (subagent) => subagent.texts.length === 2,
            () => new TranscriptBehindError(),
          ),
          Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 50 }),
        );

        expect(running).toMatchObject({
          state: "Running",
          texts: ["Count the files.", "Counting"],
          fromMainAgent: ["Count the files."],
          completed: false,
        });

        yield* recorder.reconcile({ sandboxAlive: true });
      }).pipe(Effect.provide(TEST_LAYER)),
    30_000,
  );

  it.scoped("replaces the live transcript with the final snapshot, once", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);
      const settled = snapshot("spawn-1", [
        {
          id: "turn-1",
          items: [
            userMessage("user-1", "Count the files."),
            { type: "reasoning", id: "rs-1", summary: ["**Listing the folder**"], content: [] },
            agentMessage("msg-1", "There are 3 files."),
          ],
        },
      ]);

      yield* Effect.forEach(
        [
          spawned("spawn-1", CHILD_THREAD),
          status("spawn-1", CHILD_THREAD, "active"),
          ...childTurn("spawn-1", "turn-1", [
            userMessage("user-1", "Count the files."),
            agentMessage("msg-1", "Counting…"),
          ]),
          status("spawn-1", CHILD_THREAD, "idle"),
          notified("spawn-1", CHILD_THREAD, "Counting…"),
          settled,
        ],
        recorder.onRaw,
        { discard: true },
      );

      const replaced = yield* subagentOf(conversationId, "spawn-1");

      yield* recorder.onRaw(settled);
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(replaced).toMatchObject({
        state: "Completed",
        parts: ["text", "step-start", "reasoning", "text"],
        texts: ["Count the files.", "There are 3 files."],
        completed: true,
      });
      expect(yield* subagentOf(conversationId, "spawn-1")).toMatchObject({
        parts: replaced.parts,
        texts: replaced.texts,
        rowCount: replaced.rowCount,
        completed: true,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("keeps a cut snapshot from erasing what the live stream recorded", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* Effect.forEach(
        [
          spawned("spawn-1", CHILD_THREAD),
          status("spawn-1", CHILD_THREAD, "active"),
          ...childTurn("spawn-1", "turn-1", FIRST_TURN),
          status("spawn-1", CHILD_THREAD, "idle"),
          notified("spawn-1", CHILD_THREAD, "There are 3."),
          { ...snapshot("spawn-1", [{ id: "turn-1", items: [] }]), truncated: true },
        ],
        recorder.onRaw,
        { discard: true },
      );
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(yield* subagentOf(conversationId, "spawn-1")).toMatchObject({
        texts: ["Count the files.", "There are 3."],
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("continues a messaged Codex subagent in its existing conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { id: conversationId } = yield* seedConversation;
      const firstTurn = yield* recorderFor(conversationId);
      const secondTurnItems = [
        userMessage("user-2", "Now count the folders."),
        agentMessage("msg-2", "There are 2."),
      ];

      yield* Effect.forEach(
        [
          spawned("spawn-1", CHILD_THREAD),
          status("spawn-1", CHILD_THREAD, "active"),
          ...childTurn("spawn-1", "turn-1", FIRST_TURN),
          status("spawn-1", CHILD_THREAD, "idle"),
          notified("spawn-1", CHILD_THREAD, "There are 3."),
        ],
        firstTurn.onRaw,
        { discard: true },
      );
      yield* firstTurn.reconcile({ sandboxAlive: true });

      const laterTurn = yield* recorderFor(conversationId);

      yield* laterTurn.onToolCall({
        toolCallId: "send-1",
        toolName: "send_input",
        input: JSON.stringify({ target: CHILD_THREAD, message: "Now count the folders." }),
      });
      yield* Effect.forEach(
        [
          status("send-1", CHILD_THREAD, "active"),
          ...childTurn("send-1", "turn-2", secondTurnItems),
          status("send-1", CHILD_THREAD, "idle"),
          snapshot("send-1", [
            { id: "turn-1", items: FIRST_TURN },
            { id: "turn-2", items: secondTurnItems },
          ]),
        ],
        laterTurn.onRaw,
        { discard: true },
      );
      yield* laterTurn.reconcile({ sandboxAlive: true });

      const tasks = yield* db.memberAgentConversationTask.count({ where: { conversationId } });

      expect(tasks).toBe(1);
      expect(yield* childConversations(conversationId)).toBe(1);
      expect(yield* subagentOf(conversationId, "spawn-1")).toMatchObject({
        state: "Completed",
        summary: "There are 2.",
        harnessAgentId: CHILD_THREAD,
        texts: ["Count the files.", "There are 3.", "Now count the folders.", "There are 2."],
        fromMainAgent: ["Count the files.", "Now count the folders."],
        completed: true,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("leaves a child alone when the agent it names was never recorded", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* Effect.forEach(
        [
          status("send-1", CHILD_THREAD, "active"),
          ...childTurn("send-1", "turn-1", FIRST_TURN),
          status("send-1", CHILD_THREAD, "idle"),
        ],
        recorder.onRaw,
        { discard: true },
      );
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(yield* childConversations(conversationId)).toBe(0);
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped.each(["wait-1", "send-1"])(
    "keeps two Codex subagents that came back under one call (%s) in their own tasks",
    (parentCall) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { id: conversationId } = yield* seedConversation;
        const firstTurn = yield* recorderFor(conversationId);
        const [turnA, turnB] = [threadTurn(THREAD_A), threadTurn(THREAD_B)];
        const [firstA, laterA] = SUBAGENT_TURNS.a;
        const [firstB, laterB] = SUBAGENT_TURNS.b;

        yield* Effect.forEach(
          [
            spawned("spawn-a", THREAD_A),
            spawned("spawn-b", THREAD_B),
            status("spawn-a", THREAD_A, "active"),
            status("spawn-b", THREAD_B, "active"),
            ...turnA("spawn-a", firstA.id, firstA.items),
            ...turnB("spawn-b", firstB.id, firstB.items),
          ],
          firstTurn.onRaw,
          { discard: true },
        );
        yield* firstTurn.reconcile({ sandboxAlive: true });

        const laterTurn = yield* recorderFor(conversationId);

        yield* Effect.forEach(
          [
            status(parentCall, THREAD_A, "active"),
            status(parentCall, THREAD_B, "active"),
            ...turnA(parentCall, laterA.id, laterA.items),
            ...turnB(parentCall, laterB.id, laterB.items),
            status(parentCall, THREAD_B, "idle"),
            threadSnapshot(THREAD_B)(parentCall, SUBAGENT_TURNS.b),
          ],
          laterTurn.onRaw,
          { discard: true },
        );

        const whileAWorks = yield* Effect.all({
          a: subagentOf(conversationId, "spawn-a"),
          b: subagentOf(conversationId, "spawn-b"),
        });

        yield* Effect.forEach(
          [
            status(parentCall, THREAD_A, "idle"),
            threadSnapshot(THREAD_A)(parentCall, SUBAGENT_TURNS.a),
          ],
          laterTurn.onRaw,
          { discard: true },
        );
        yield* laterTurn.reconcile({ sandboxAlive: true });

        const a = yield* subagentOf(conversationId, "spawn-a");
        const b = yield* subagentOf(conversationId, "spawn-b");
        const tasks = yield* db.memberAgentConversationTask.count({ where: { conversationId } });

        expect(tasks).toBe(2);
        expect(yield* childConversations(conversationId)).toBe(2);
        expect(whileAWorks.a.state).toBe("Running");
        expect(whileAWorks.b).toMatchObject({ state: "Completed", summary: "There are 2." });
        expect(Option.getOrNull(a.child)?.id).not.toBe(Option.getOrNull(b.child)?.id);
        expect(a).toMatchObject({
          state: "Completed",
          summary: "There are 3.",
          harnessAgentId: THREAD_A,
          texts: ["Count the files.", "Counting files.", "Now the hidden files.", "There are 3."],
          fromMainAgent: ["Count the files.", "Now the hidden files."],
          completed: true,
        });
        expect(b).toMatchObject({
          state: "Completed",
          summary: "There are 2.",
          harnessAgentId: THREAD_B,
          texts: ["Count the folders.", "Counting folders.", "Now the empty ones.", "There are 2."],
          fromMainAgent: ["Count the folders.", "Now the empty ones."],
          completed: true,
        });
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scopedLive(
    "scrubs a split secret and printed tokens before writing a Codex subagent",
    () =>
      Effect.gen(function* () {
        const { id: conversationId } = yield* seedConversation;
        const recorder = yield* harnessRecorderFor({
          conversationId,
          agentKind: "codex",
          secrets: [SECRET],
        });
        const delta = (text: string) =>
          child("spawn-1", "item/agentMessage/delta", {
            turnId: "turn-1",
            itemId: "msg-1",
            delta: text,
          });

        yield* Effect.forEach(
          [
            spawned("spawn-1", CHILD_THREAD),
            status("spawn-1", CHILD_THREAD, "active"),
            ...childTurn("spawn-1", "turn-1", [
              userMessage("user-1", "Check the token."),
              printedToken,
            ]),
            delta("The key is sk-sec"),
            delta("ret-value, keep it."),
          ],
          recorder.onRaw,
          { discard: true },
        );

        const running = yield* subagentOf(conversationId, "spawn-1").pipe(
          Effect.filterOrFail(
            ({ texts }) => texts.at(-1)?.endsWith("keep it.") === true,
            () => new TranscriptBehindError(),
          ),
          Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 50 }),
        );

        yield* recorder.reconcile({ sandboxAlive: true });

        expect(running).toMatchObject({
          texts: ["Check the token.", "The key is [Redacted], keep it."],
          outputs: [{ exitCode: 0, output: "token [Redacted]", status: "completed" }],
        });
      }).pipe(Effect.provide(TEST_LAYER)),
    30_000,
  );
});
