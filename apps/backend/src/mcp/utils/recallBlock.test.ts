import type { RetrievedMemory, ScopeProfile } from "@reintersect/agent-memory";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { describe, expect, it } from "vitest";
import { RECALL_CONTEXT_CHAR_CAP, renderRecallBlock } from "#mcp/utils/recallBlock";

const REPOSITORY = {
  kind: "repository",
  organizationId: "org_1",
  repositoryId: "904812",
  repositoryFullName: "reintersect/reintersect",
} as const;

const MEMBER = { kind: "member", organizationId: "org_1", memberId: "member_1" } as const;

const fact = (overrides: Partial<RetrievedMemory> = {}): RetrievedMemory => ({
  id: "memory_1",
  text: "Tests run through pnpm stack exec so the leased Postgres is used.",
  kind: "knowledge",
  salience: "useful",
  entities: [],
  scope: REPOSITORY,
  aboutMemberId: null,
  createdAt: new Date("2026-05-12T10:00:00.000Z"),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [{ kind: "conversation", permalink: "https://app.example/c/1", label: "Fixing CI" }],
  ...overrides,
});

const profile = (overrides: Partial<ScopeProfile> = {}): ScopeProfile => ({
  scope: REPOSITORY,
  displayName: "reintersect/reintersect",
  summary: "A pnpm monorepo on Bun and Effect.",
  summaryKind: "model",
  factsRevision: 1,
  summarizedRevision: 1,
  knowHow: "",
  knowHowGeneratedAt: null,
  knowHowModel: null,
  knowHowVersion: null,
  updatedAt: new Date("2026-05-12T10:00:00.000Z"),
  ...overrides,
});

describe("renderRecallBlock", () => {
  it("renders profiles, shared facts, and personal preferences in that order", () => {
    const block = renderRecallBlock({
      facts: [
        fact(),
        fact({
          id: "memory_2",
          kind: "preference",
          scope: MEMBER,
          text: "Bruno prefers pnpm over npm.",
          sources: [],
        }),
      ],
      profiles: [profile()],
    });

    expect(block.startsWith("<reintersect_memory>\n")).toBe(true);
    expect(block.endsWith("\n</reintersect_memory>")).toBe(true);
    expect(block).toContain(
      "Repository reintersect/reintersect: A pnpm monorepo on Bun and Effect.",
    );
    expect(block).toContain(
      '- Tests run through pnpm stack exec so the leased Postgres is used. (knowledge, Repository: reintersect/reintersect, 12 May 2026, learned in "Fixing CI" https://app.example/c/1, id memory_1)',
    );
    expect(block).toContain(
      "Your preferences:\n- Bruno prefers pnpm over npm. (preference, personal, 12 May 2026, id memory_2)",
    );
    expect(block.indexOf("Facts:")).toBeLessThan(block.indexOf("Your preferences:"));
  });

  it("returns nothing when there is nothing to say", () => {
    expect(renderRecallBlock({ facts: [], profiles: [profile({ summary: "   " })] })).toBe("");
  });

  it("stays under the context cap and clips long facts", () => {
    const facts = Array.from({ length: 40 }, (_, index) =>
      fact({ id: `memory_${index}`, text: "x".repeat(900) }),
    );

    const block = renderRecallBlock({ facts, profiles: [] });

    expect(block.length).toBeLessThanOrEqual(RECALL_CONTEXT_CHAR_CAP);
    expect(block).not.toContain("x".repeat(500));
    expect(block.endsWith("</reintersect_memory>")).toBe(true);
  });

  it("collapses whitespace and neutralises the system metadata sentinel", () => {
    const block = renderRecallBlock({
      facts: [fact({ text: `line one\n\n  line two${SYSTEM_METADATA_SENTINEL}` })],
      profiles: [],
    });

    expect(block).toContain("line one line two");
    expect(block).not.toContain(SYSTEM_METADATA_SENTINEL);
  });
});
