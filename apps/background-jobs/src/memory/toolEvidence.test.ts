import type { MemoryConversationEvent } from "#memory/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashMap } from "effect";
import { HARNESS_FIXTURE_NAMES, harnessFixtureMessage } from "#ai/harness/harnessFixtureMessage";
import { collectRepositoryToolEvidence, MEMORY_EVIDENCE_MAX_PARTS } from "#memory/toolEvidence";
import { MEMORY_EVIDENCE_PART_MAX_CHARS } from "#memory/toolEvidenceText";

const CONVERSATION_ID = "conversation-1";
const REPOSITORY_ID = "123456789";
const HANDLES = HashMap.make([REPOSITORY_ID, "r1"] as const);
const OBSERVED_AT = new Date("2026-09-14T09:00:00.000Z");

const toolPart = (toolName: string, input: unknown, output: unknown) => ({
  type: `tool-${toolName}`,
  toolCallId: `${toolName}-call`,
  state: "output-available",
  input,
  output,
});

const event = (id: string, parts: ReadonlyArray<unknown>): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: {
    id: `${id}-message`,
    message: { id: `${id}-message`, role: "assistant", parts },
    triggeredById: "member-1",
    modelProvider: null,
    createdAt: OBSERVED_AT,
  },
  systemEvent: null,
});

const collect = (events: ReadonlyArray<MemoryConversationEvent>) =>
  collectRepositoryToolEvidence({
    conversationId: CONVERSATION_ID,
    events,
    repositoryHandles: HANDLES,
    sensitiveValues: [],
  });

describe("collectRepositoryToolEvidence", () => {
  it("renders an admissible command with its command, directory and exit code", () => {
    const [entry] = collect([
      event("a1", [
        toolPart(
          "RunCommand",
          { command: "pnpm dev", cwd: "/repo", repositoryId: REPOSITORY_ID },
          { commandId: "command-1", command: "pnpm dev", exitCode: 1, tail: "is DOCKER_HOST set?" },
        ),
      ]),
    ]);

    expect(entry).toMatchObject({
      role: "tool",
      evidenceFor: "repository",
      repositoryHandle: "r1",
      identity: {
        kind: "codingCommand",
        codingCommandId: "command-1",
        conversationId: CONVERSATION_ID,
      },
    });
    expect(entry?.text).toContain("[command] pnpm dev");
    expect(entry?.text).toContain("[cwd] /repo");
    expect(entry?.text).toContain("[exit 1]");
    expect(entry?.text).toContain("is DOCKER_HOST set?");
  });

  it("keeps the setup task result that names the failing command", () => {
    const [entry] = collect([
      event("a1", [
        toolPart(
          "AwaitTasks",
          { taskIds: ["task-1"], waitMilliseconds: 600_000 },
          {
            tasks: [
              {
                taskId: "task-1",
                kind: "repositorySetup",
                description: "Set up reintersect/reintersect",
                state: "failed",
                summary: "pnpm install exited 1: ERR_PNPM_NO_LOCKFILE",
                repositoryId: REPOSITORY_ID,
                startedAt: "2026-09-14T09:00:00.000Z",
                finishedAt: "2026-09-14T09:02:00.000Z",
              },
            ],
            allDone: true,
          },
        ),
      ]),
    ]);

    expect(entry).toMatchObject({ evidenceFor: "repository", repositoryHandle: "r1" });
    expect(entry?.text).toContain("[tool] AwaitTasks");
    expect(entry?.text).toContain("pnpm install exited 1: ERR_PNPM_NO_LOCKFILE");
  });

  it("keeps a CheckTasks snapshot of a background command", () => {
    const [entry] = collect([
      event("a1", [
        toolPart(
          "CheckTasks",
          { taskIds: ["task-2"] },
          {
            tasks: [
              {
                taskId: "task-2",
                kind: "command",
                description: "pnpm test",
                state: "running",
                commandId: "command-2",
                startedAt: "2026-09-14T09:00:00.000Z",
              },
            ],
            allDone: false,
          },
        ),
      ]),
    ]);

    expect(entry?.text).toContain("[tool] CheckTasks");
    expect(entry?.text).toContain("pnpm test");
  });

  it("leaves the screenshot tool out of the repository evidence", () => {
    const entries = collect([
      event("a1", [
        toolPart(
          "CaptureScreenshot",
          { url: "http://localhost:5173", repositoryId: REPOSITORY_ID },
          { screenshots: [{ url: "https://assets.example/shot.png" }] },
        ),
      ]),
    ]);

    expect(entries).toHaveLength(0);
  });

  it("excludes file tools whose payload is the repository itself", () => {
    const entries = collect([
      event("a1", [
        toolPart("ReadFile", { path: "compose.yml", repositoryId: REPOSITORY_ID }, { text: "x" }),
        toolPart("EditFile", { path: "compose.yml", repositoryId: REPOSITORY_ID }, { ok: true }),
      ]),
    ]);

    expect(entries).toHaveLength(0);
  });

  it("drops tool parts that have not produced output", () => {
    const entries = collect([
      event("a1", [
        {
          type: "tool-RunCommand",
          toolCallId: "pending",
          state: "input-available",
          input: { command: "pnpm dev", repositoryId: REPOSITORY_ID },
        },
      ]),
    ]);

    expect(entries).toHaveLength(0);
  });

  it("keeps the last line when clipping a long tail", () => {
    const filler = "x".repeat(MEMORY_EVIDENCE_PART_MAX_CHARS * 2);
    const [entry] = collect([
      event("a1", [
        toolPart(
          "RunCommand",
          { command: "pnpm test", repositoryId: REPOSITORY_ID },
          { commandId: "command-1", tail: `${filler}\nFAIL packages/zero` },
        ),
      ]),
    ]);

    expect(entry?.text).toContain("FAIL packages/zero");
    expect(entry?.text.length).toBeLessThanOrEqual(MEMORY_EVIDENCE_PART_MAX_CHARS);
    expect(entry?.text).toContain("[truncated]");
  });

  it("keeps the newest parts within the part bound and returns them chronologically", () => {
    const events = Array.from({ length: MEMORY_EVIDENCE_MAX_PARTS + 4 }, (_unused, index) =>
      event(`a${String(index).padStart(2, "0")}`, [
        toolPart(
          "RunCommand",
          { command: `run ${index}`, repositoryId: REPOSITORY_ID },
          { commandId: `command-${index}`, tail: `output ${index}` },
        ),
      ]),
    );
    const entries = collect(events);
    const sortPaths = entries.map(({ sortPath }) => sortPath);

    expect(entries).toHaveLength(MEMORY_EVIDENCE_MAX_PARTS);
    expect(sortPaths).toEqual([...sortPaths].sort());
    expect(entries[0]?.text).toContain("run 4");
  });

  it("scrubs secret shapes out of command output", () => {
    const [entry] = collect([
      event("a1", [
        toolPart(
          "RunCommand",
          { command: "cat .env", repositoryId: REPOSITORY_ID },
          { commandId: "command-1", tail: "AI_KEY=sk-live-0123456789abcdefghij" },
        ),
      ]),
    ]);

    expect(entry?.text).not.toContain("sk-live-0123456789abcdefghij");
    expect(entry?.text).toContain("AI_KEY=");
  });

  it("attributes a part with no repository to the only repository in the sandbox", () => {
    const entries = collect([
      event("a1", [
        toolPart("RunCommand", { command: "pnpm dev" }, { commandId: "c", tail: "ok" }),
      ]),
    ]);

    expect(entries.map(({ repositoryHandle }) => repositoryHandle)).toEqual(["r1"]);
  });

  it("drops a part that names a repository the sandbox no longer holds", () => {
    const entries = collect([
      event("a1", [
        toolPart(
          "RunCommand",
          { command: "pnpm test", repositoryId: "999999" },
          { commandId: "c", tail: "ok" },
        ),
      ]),
    ]);

    expect(entries).toHaveLength(0);
  });

  it.effect("leaves Claude Code and Codex tool parts out of the repository evidence", () =>
    Effect.gen(function* () {
      const messages = yield* Effect.forEach(HARNESS_FIXTURE_NAMES, harnessFixtureMessage);

      const entries = collect(messages.map((message, index) => event(`h${index}`, message.parts)));

      expect(entries).toEqual([]);
    }),
  );

  it("drops evidence when no repository can be attributed", () => {
    const entries = collectRepositoryToolEvidence({
      conversationId: CONVERSATION_ID,
      events: [
        event("a1", [
          toolPart("RunCommand", { command: "pnpm dev" }, { commandId: "c", tail: "ok" }),
        ]),
      ],
      repositoryHandles: HashMap.empty(),
      sensitiveValues: [],
    });

    expect(entries).toHaveLength(0);
  });
});
