import type { MemoryRecordOperation, MemoryScope, MemoryWrite } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { rescopeOperations } from "./rescopeOperations";

const ORGANIZATION_ID = "org_2h9k";

const PLACEHOLDER: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: "dm-pair-mem_12-mem_41",
};

const PAIR: MemoryScope = {
  kind: "pair",
  organizationId: ORGANIZATION_ID,
  memberAId: "mem_12",
  memberBId: "mem_41",
};

const REAL_CIRCLE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: "team_7",
};

const memory = (scope: MemoryScope, text: string): MemoryWrite => ({
  scope,
  kind: "knowledge",
  text,
  salience: "useful",
  aboutMemberId: null,
  validUntil: null,
  dueAt: null,
  tag: null,
  provenance: [],
  entities: [],
  relations: [],
  extractionVersion: null,
  recordedAt: new Date("2026-10-11T12:00:00.000Z"),
});

const add = (scope: MemoryScope, text: string): MemoryRecordOperation => ({
  operation: "add",
  memory: memory(scope, text),
});

describe("rescopeOperations", () => {
  it("leaves operations alone without a rescope", () => {
    const operations = [add(REAL_CIRCLE, "The launch moved to May")];

    expect(rescopeOperations(operations, undefined)).toBe(operations);
  });

  it("moves placeholder operations to the pair scope and drops everything else", () => {
    const rescoped = rescopeOperations(
      [
        add(PLACEHOLDER, "They settled on Thursday standups"),
        add(REAL_CIRCLE, "The launch moved to May"),
        add({ kind: "workspace", organizationId: ORGANIZATION_ID }, "The office closes Friday"),
        add(
          { kind: "member", organizationId: ORGANIZATION_ID, memberId: "mem_12" },
          "Prefers mornings",
        ),
      ],
      { from: PLACEHOLDER, to: PAIR },
    );

    expect(Array.map(rescoped, ({ memory: { scope, text } }) => ({ scope, text }))).toStrictEqual([
      { scope: PAIR, text: "They settled on Thursday standups" },
    ]);
  });

  it("keeps a supersede pointing at the same earlier memory", () => {
    const rescoped = rescopeOperations(
      [
        {
          operation: "supersede",
          supersedesId: "mem_old",
          memory: memory(PLACEHOLDER, "Standups moved to Wednesday"),
        },
      ],
      { from: PLACEHOLDER, to: PAIR },
    );

    expect(rescoped).toStrictEqual([
      {
        operation: "supersede",
        supersedesId: "mem_old",
        memory: memory(PAIR, "Standups moved to Wednesday"),
      },
    ]);
  });
});
