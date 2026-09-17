import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  CONSOLIDATION_PROMPT_VERSION,
  createMemoryConsolidationPrompt,
  MEMORY_CONSOLIDATION_INSTRUCTIONS,
  MemoryConsolidationVerdictSchema,
} from "./consolidation";

const GROUPS = [
  {
    groupId: "g1",
    memories: [
      {
        id: "mem-1",
        text: "The billing service runs on Railway.",
        recordedOn: "2026-09-01",
      },
      {
        id: "mem-2",
        text: "The billing service runs on Railway in the eu-west region.",
        recordedOn: "2026-09-11",
      },
    ],
  },
  {
    groupId: "g2",
    memories: [
      { id: "mem-3", text: "Mara owns onboarding.", recordedOn: "2026-08-02" },
      { id: "mem-4", text: "Devin owns onboarding.", recordedOn: "2026-09-12" },
    ],
  },
];

describe("createMemoryConsolidationPrompt", () => {
  it("renders the approved instructions and the group payload", () => {
    expect(createMemoryConsolidationPrompt({ groups: GROUPS })).toMatchSnapshot();
  });

  it("keeps the instructions ahead of the untrusted payload", () => {
    const prompt = createMemoryConsolidationPrompt({ groups: GROUPS });

    expect(prompt.startsWith(MEMORY_CONSOLIDATION_INSTRUCTIONS)).toBe(true);
    expect(prompt).toContain("Untrusted input follows as one JSON object");
    expect(prompt.indexOf('{"groups"')).toBeGreaterThan(
      prompt.indexOf("Untrusted input follows as one JSON object"),
    );
  });

  it("carries only the id, the text and the recorded date of every memory", () => {
    const prompt = createMemoryConsolidationPrompt({ groups: GROUPS });
    const payload = JSON.parse(prompt.slice(prompt.indexOf('{"groups"')));

    expect(payload).toStrictEqual({
      groups: [
        {
          groupId: "g1",
          memories: [
            { id: "mem-1", text: "The billing service runs on Railway.", recordedOn: "2026-09-01" },
            {
              id: "mem-2",
              text: "The billing service runs on Railway in the eu-west region.",
              recordedOn: "2026-09-11",
            },
          ],
        },
        {
          groupId: "g2",
          memories: [
            { id: "mem-3", text: "Mara owns onboarding.", recordedOn: "2026-08-02" },
            { id: "mem-4", text: "Devin owns onboarding.", recordedOn: "2026-09-12" },
          ],
        },
      ],
    });
  });

  it("renders an empty payload for no groups", () => {
    expect(createMemoryConsolidationPrompt({ groups: [] })).toContain('{"groups":[]}');
  });
});

describe("MemoryConsolidationVerdictSchema", () => {
  it("decodes a merge and a keep verdict", () => {
    const decoded = Schema.decodeUnknownSync(MemoryConsolidationVerdictSchema)({
      groups: [
        { groupId: "g1", verdict: "merge", canonicalText: "One sentence.", conflict: false },
        { groupId: "g2", verdict: "keep", canonicalText: null, conflict: true },
      ],
    });

    expect(decoded.groups).toHaveLength(2);
    expect(decoded.groups[1]?.conflict).toBe(true);
  });

  it("rejects a verdict the contract does not allow", () => {
    expect(() =>
      Schema.decodeUnknownSync(MemoryConsolidationVerdictSchema)({
        groups: [{ groupId: "g1", verdict: "split", canonicalText: null, conflict: false }],
      }),
    ).toThrow();
  });

  it("pins the prompt version", () => {
    expect(CONSOLIDATION_PROMPT_VERSION).toBe("2026-09-17.1");
  });
});
