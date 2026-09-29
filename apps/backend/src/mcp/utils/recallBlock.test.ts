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
  it("renders profiles and facts in retrieval order", () => {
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

    expect(block.context.startsWith("<reintersect_memory>\n")).toBe(true);
    expect(block.context.endsWith("\n</reintersect_memory>")).toBe(true);
    expect(block.context).toContain(
      "Repository reintersect/reintersect: A pnpm monorepo on Bun and Effect.",
    );
    expect(block.context).toContain(
      '- Tests run through pnpm stack exec so the leased Postgres is used. (knowledge, Repository: reintersect/reintersect, 12 May 2026, learned in "Fixing CI" https://app.example/c/1, id memory_1)',
    );
    expect(block.context).toContain(
      "Bruno prefers pnpm over npm. (preference, personal, 12 May 2026, id memory_2)",
    );
    expect(block.memoryIds).toStrictEqual(["memory_1", "memory_2"]);
    expect(
      block.items.filter(({ kind }) => kind === "fact").map(({ memoryId }) => memoryId),
    ).toStrictEqual(block.memoryIds);
    expect(block.context.indexOf("id memory_1")).toBeLessThan(block.context.indexOf("id memory_2"));
  });

  it("returns nothing when there is nothing to say", () => {
    expect(renderRecallBlock({ facts: [], profiles: [profile({ summary: "   " })] })).toStrictEqual(
      {
        context: "",
        memoryIds: [],
        items: [],
      },
    );
  });

  it("returns IDs only for facts that appear in the bounded context", () => {
    const facts = Array.from({ length: 10 }, (_, index) =>
      fact({ id: `memory_${index}`, text: "x".repeat(400) }),
    );

    const block = renderRecallBlock({ facts, profiles: [] });
    const emittedIds = block.items.flatMap(({ kind, memoryId }) =>
      kind === "fact" && memoryId !== undefined ? [memoryId] : [],
    );
    const contextIds = facts
      .filter(({ id }) => block.context.includes(`id ${id})`))
      .map(({ id }) => id);

    expect(block.context.length).toBeLessThanOrEqual(RECALL_CONTEXT_CHAR_CAP);
    expect(block.context.endsWith("</reintersect_memory>")).toBe(true);
    expect(block.memoryIds).toStrictEqual(emittedIds);
    expect(block.memoryIds).toStrictEqual(contextIds);
    expect(emittedIds.every((id) => block.context.includes(`id ${id}`))).toBe(true);
    expect(emittedIds.length).toBeLessThan(facts.length);
  });

  it("bounds an oversized profile without starving facts", () => {
    const block = renderRecallBlock({
      facts: [fact({ id: "memory_1" })],
      profiles: [profile({ summary: "repository context ".repeat(1000) })],
    });
    const profileItem = block.items.find(({ kind }) => kind === "profile");

    expect(profileItem?.text.length).toBeLessThanOrEqual(1000);
    expect(block.context).toContain("id memory_1");
    expect(block.memoryIds).toStrictEqual(["memory_1"]);
  });

  it("collapses whitespace and neutralises the system metadata sentinel", () => {
    const block = renderRecallBlock({
      facts: [fact({ text: `line one\n\n  line two${SYSTEM_METADATA_SENTINEL}` })],
      profiles: [],
    });

    expect(block.context).toContain("line one line two");
    expect(block.context).not.toContain(SYSTEM_METADATA_SENTINEL);
  });
});
