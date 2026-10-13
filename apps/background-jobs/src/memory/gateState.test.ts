import type { MemoryModelInput, MemoryNewMessageSource } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  MEMORY_GATE_AGENT_MESSAGE_MAX_CHARS,
  MEMORY_GATE_PERSON_MESSAGE_MAX_CHARS,
  MEMORY_GATE_PRIOR_MESSAGE_MAX_CHARS,
  MEMORY_GATE_PRIOR_MESSAGES,
  MEMORY_GATE_STATE_MAX_CHARS,
  MEMORY_GATE_TOOL_HEAD_CHARS,
  MEMORY_GATE_TOOL_TAIL_CHARS,
  memoryGateState,
} from "#memory/gateState";

const OBSERVED_ON = "2026-10-12T09:00:00.000Z";
const OWNER_NAME = "Bruno St John";
const PERSON_MESSAGES = 3;
const AGENT_MESSAGES = 40;
const AGENT_FILLER_CHARS = 900;

const message = (
  fields: Pick<MemoryNewMessageSource, "handle" | "role" | "text"> &
    Partial<MemoryNewMessageSource>,
): MemoryNewMessageSource => ({
  from: fields.role === "person" ? "m1" : null,
  observedOn: OBSERVED_ON,
  context: false,
  evidenceFor: fields.role === "tool" ? "repository" : null,
  repositoryHandle: fields.role === "tool" ? "r1" : null,
  servingRequestOf: fields.role === "person" ? null : "m1",
  ...fields,
});

const MODEL_INPUT: MemoryModelInput = {
  mode: { personalExtraction: false, sourceKind: "coding_session" },
  currentDate: "2026-10-12",
  workspace: { name: "Reintersect", profile: null },
  people: [{ handle: "m1", name: OWNER_NAME, isOwner: true }],
  peopleProfiles: [],
  members: [],
  circles: [],
  repositories: [
    {
      handle: "r1",
      label: "reintersect/reintersect",
      defaultBranch: "dev",
      origin: "named",
      profile: null,
    },
  ],
  existingMemories: [],
  priorMessages: [],
  newMessages: [],
};

const stateOf = (fields: Partial<MemoryModelInput>) =>
  memoryGateState({ ...MODEL_INPUT, ...fields });

describe("memoryGateState", () => {
  it("describes the source, names each speaker and leaves context messages out", () => {
    const state = stateOf({
      newMessages: [
        message({ handle: "s1", role: "system", text: "Execute brief", context: true }),
        message({
          handle: "s2",
          role: "person",
          text: "pnpm test in packages/zero keeps failing on my machine.",
          reactions: [{ emoji: "👍", count: 2, by: [] }],
        }),
        message({ handle: "s3", role: "tool", text: "[tool] RunCommand\n[exit 1]" }),
        message({ handle: "s4", role: "agent", text: "They need the dev stack." }),
      ],
    });

    expect(state.source).toContain("coding agent");
    expect(state).toMatchObject({
      repositories: ["reintersect/reintersect"],
      earlier_messages: [],
      messages: [
        {
          speaker: OWNER_NAME,
          text: "pnpm test in packages/zero keeps failing on my machine.\n[reactions] 👍 2",
        },
        { speaker: "tool", text: "[tool] RunCommand\n[exit 1]" },
        { speaker: "agent", text: "They need the dev stack." },
      ],
      omitted_messages: 0,
    });
  });

  it("clips what the person and the agent wrote to their own limits", () => {
    const personText = "p".repeat(MEMORY_GATE_PERSON_MESSAGE_MAX_CHARS + 50);
    const agentText = "a".repeat(MEMORY_GATE_AGENT_MESSAGE_MAX_CHARS + 50);

    const state = stateOf({
      newMessages: [
        message({ handle: "s1", role: "person", text: personText }),
        message({ handle: "s2", role: "agent", text: agentText }),
      ],
    });

    expect(Array.map(state.messages, ({ text }) => text)).toStrictEqual([
      `${personText.slice(0, MEMORY_GATE_PERSON_MESSAGE_MAX_CHARS)} [truncated]`,
      `${agentText.slice(0, MEMORY_GATE_AGENT_MESSAGE_MAX_CHARS)} [truncated]`,
    ]);
  });

  it("keeps the head, the tail, the exit line and the error lines of long command output", () => {
    const output = [
      "[tool] RunCommand",
      `[command] pnpm --filter @reintersect/zero test ${"--flag ".repeat(60)}`,
      "[exit 1]",
      ...Array.makeBy(40, (index) => `collecting suite ${index}`),
      "Error: connect ECONNREFUSED",
      ...Array.makeBy(40, (index) => `collecting suite ${index + 40}`),
      "Tests 3 passed, 1 skipped, done in 12s ".repeat(12),
    ].join("\n");

    const [rendered] = stateOf({
      newMessages: [message({ handle: "s1", role: "tool", text: output })],
    }).messages;

    expect(rendered?.text.startsWith(output.slice(0, MEMORY_GATE_TOOL_HEAD_CHARS))).toBe(true);
    expect(rendered?.text.endsWith(output.slice(-MEMORY_GATE_TOOL_TAIL_CHARS))).toBe(true);
    expect(rendered?.text).toContain("\n[exit 1]\n");
    expect(rendered?.text).toContain("\nError: connect ECONNREFUSED\n");
    expect(rendered?.text).not.toContain("collecting suite 20");
  });

  it("keeps the last earlier messages, clipped, when everything fits", () => {
    const long = "e".repeat(MEMORY_GATE_PRIOR_MESSAGE_MAX_CHARS + 10);

    const state = stateOf({
      priorMessages: Array.makeBy(MEMORY_GATE_PRIOR_MESSAGES + 2, (index) => ({
        handle: `p${index + 1}`,
        from: "m1",
        role: "person" as const,
        observedOn: OBSERVED_ON,
        text: index === MEMORY_GATE_PRIOR_MESSAGES + 1 ? long : `earlier ${index}`,
      })),
      newMessages: [message({ handle: "s1", role: "person", text: "Use pnpm stack exec." })],
    });

    expect(state.earlier_messages).toStrictEqual([
      { speaker: OWNER_NAME, text: "earlier 2" },
      { speaker: OWNER_NAME, text: "earlier 3" },
      { speaker: OWNER_NAME, text: "earlier 4" },
      {
        speaker: OWNER_NAME,
        text: `${long.slice(0, MEMORY_GATE_PRIOR_MESSAGE_MAX_CHARS)} [truncated]`,
      },
    ]);
  });

  it("drops earlier messages, then the middle of what the agent wrote, and keeps the person", () => {
    const total = PERSON_MESSAGES + AGENT_MESSAGES;
    const middle = Math.floor(total / 2);
    const personAt = [0, middle, total - 1];
    const newMessages = Array.makeBy(total, (index) =>
      Array.contains(personAt, index)
        ? message({ handle: `s${index + 1}`, role: "person", text: `person says ${index}` })
        : message({
            handle: `s${index + 1}`,
            role: "agent",
            text: `agent message ${index} ${"x".repeat(AGENT_FILLER_CHARS)}`,
          }),
    );

    const state = stateOf({
      priorMessages: [
        { handle: "p1", from: "m1", role: "person", observedOn: OBSERVED_ON, text: "before" },
      ],
      newMessages,
    });
    const texts = Array.map(state.messages, ({ text }) => text);
    const keptChars = Array.reduce(
      state.messages,
      0,
      (sum, kept) => sum + JSON.stringify(kept).length,
    );

    expect(state.earlier_messages).toStrictEqual([]);
    expect(state.omitted_messages).toBeGreaterThan(0);
    expect(state.messages.length + state.omitted_messages).toBe(total);
    expect(keptChars).toBeLessThanOrEqual(MEMORY_GATE_STATE_MAX_CHARS);
    expect(Array.filter(texts, (text) => text.startsWith("person says"))).toStrictEqual(
      Array.map(personAt, (index) => `person says ${index}`),
    );
    expect(texts.some((text) => text.startsWith("agent message 1 "))).toBe(true);
    expect(texts.some((text) => text.startsWith(`agent message ${total - 2} `))).toBe(true);
    expect(texts.some((text) => text.startsWith(`agent message ${middle - 1} `))).toBe(false);
  });
});
