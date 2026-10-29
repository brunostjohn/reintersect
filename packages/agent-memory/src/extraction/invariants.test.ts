import type { MemoryNewMessageSource } from "#source/types";
import type { MemoryValidationCode, MemoryValidationSeverity } from "./invariants";
import { describe, expect, it } from "vitest";
import {
  attributionIssues,
  dropsMemory,
  dueOnIssues,
  kindScopeIssues,
  MEMORY_VALIDATION_SEVERITIES,
  memoryValidationIssue,
  pageOnlySupportIssues,
  supersedeIssues,
  tagIssues,
  textIssues,
  toolEvidenceIssues,
  validUntilIssues,
} from "./invariants";
import { MEMORY_TEXT_MAX_WORDS } from "./schemas";

const PATH = ["memories", 0] as const;

const CLARIFICATION_PATH = ["clarifications", 0] as const;

interface CodeCase {
  readonly code: MemoryValidationCode;
  readonly severity: MemoryValidationSeverity;
  readonly path: ReadonlyArray<string | number>;
}

const codeCases: ReadonlyArray<CodeCase> = [
  {
    code: "unknown_member_handle",
    severity: "repairable",
    path: [...PATH, "scope", "memberHandle"],
  },
  {
    code: "unknown_circle_handle",
    severity: "repairable",
    path: [...PATH, "scope", "circleHandle"],
  },
  {
    code: "unknown_repository_handle",
    severity: "repairable",
    path: [...PATH, "scope", "repositoryHandle"],
  },
  { code: "unknown_memory_handle", severity: "repairable", path: [...PATH, "supersedes"] },
  {
    code: "unknown_message_handle",
    severity: "repairable",
    path: [...PATH, "sources", 0, "messageHandle"],
  },
  { code: "personal_kind_not_allowed", severity: "repairable", path: [...PATH, "kind"] },
  { code: "personal_scope", severity: "repairable", path: [...PATH, "scope"] },
  { code: "circle_not_allowed", severity: "repairable", path: [...PATH, "scope", "circleHandle"] },
  {
    code: "repository_not_allowed",
    severity: "repairable",
    path: [...PATH, "scope", "repositoryHandle"],
  },
  { code: "private_source_scope", severity: "repairable", path: [...PATH, "scope"] },
  { code: "repository_kind", severity: "repairable", path: [...PATH, "kind"] },
  { code: "tool_evidence_scope", severity: "repairable", path: [...PATH, "scope"] },
  { code: "supersede_scope_mismatch", severity: "repairable", path: [...PATH, "supersedes"] },
  { code: "supersede_target_retired", severity: "repairable", path: [...PATH, "supersedes"] },
  {
    code: "member_supersede_not_allowed",
    severity: "repairable",
    path: [...PATH, "supersedes"],
  },
  { code: "supersede_duplicate_target", severity: "repairable", path: [...PATH, "supersedes"] },
  { code: "third_party_kind", severity: "repairable", path: [...PATH, "kind"] },
  { code: "unsupported_memory", severity: "repairable", path: [...PATH, "sources"] },
  { code: "page_only_support", severity: "normalisable", path: [...PATH, "sources"] },
  { code: "private_source_rescoped", severity: "normalisable", path: [...PATH, "scope"] },
  { code: "private_source_dropped", severity: "normalisable", path: [...PATH, "scope"] },
  {
    code: "private_source_supersede_outside",
    severity: "normalisable",
    path: [...PATH, "supersedes"],
  },
  { code: "quote_not_verbatim", severity: "normalisable", path: [...PATH, "sources", 0, "quote"] },
  {
    code: "quote_contains_secret",
    severity: "normalisable",
    path: [...PATH, "sources", 0, "quote"],
  },
  { code: "valid_until_unsupported", severity: "normalisable", path: [...PATH, "validUntil"] },
  { code: "valid_until_past", severity: "normalisable", path: [...PATH, "validUntil"] },
  { code: "ended_standing_valid_until", severity: "normalisable", path: [...PATH, "validUntil"] },
  { code: "due_on_unsupported", severity: "normalisable", path: [...PATH, "dueOn"] },
  { code: "tag_unsupported", severity: "normalisable", path: [...PATH, "tag"] },
  { code: "about_member_mismatch", severity: "normalisable", path: [...PATH, "aboutMember"] },
  {
    code: "unknown_about_member_handle",
    severity: "normalisable",
    path: [...PATH, "aboutMember"],
  },
  { code: "repository_about_member", severity: "normalisable", path: [...PATH, "aboutMember"] },
  { code: "duplicate_in_batch", severity: "normalisable", path: [...PATH, "text"] },
  { code: "duplicate_of_existing", severity: "normalisable", path: [...PATH, "text"] },
  { code: "blocked_by_forget", severity: "normalisable", path: [...PATH, "text"] },
  { code: "text_length", severity: "normalisable", path: [...PATH, "text"] },
  { code: "run_cap", severity: "normalisable", path: [...PATH] },
  { code: "repository_cap", severity: "normalisable", path: [...PATH] },
  { code: "scope_cap", severity: "normalisable", path: [...PATH] },
  { code: "supersede_target_missing", severity: "normalisable", path: [...PATH, "supersedes"] },
  { code: "supersede_target_on_add", severity: "normalisable", path: [...PATH, "supersedes"] },
  { code: "salience_unknown", severity: "normalisable", path: [...PATH, "salience"] },
  { code: "core_salience_cap", severity: "normalisable", path: [...PATH, "salience"] },
  {
    code: "entity_name_not_in_text",
    severity: "normalisable",
    path: [...PATH, "entities", 0, "name"],
  },
  {
    code: "entity_member_mismatch",
    severity: "normalisable",
    path: [...PATH, "entities", 0, "memberHandle"],
  },
  { code: "entities_cap", severity: "normalisable", path: [...PATH, "entities"] },
  {
    code: "alias_not_in_text",
    severity: "normalisable",
    path: [...PATH, "entities", 0, "aliases", 0],
  },
  {
    code: "alias_pronoun",
    severity: "normalisable",
    path: [...PATH, "entities", 0, "aliases", 1],
  },
  { code: "relation_entity_unknown", severity: "normalisable", path: [...PATH, "relations", 0] },
  { code: "relations_cap", severity: "normalisable", path: [...PATH, "relations"] },
  { code: "memory_contains_secret_shape", severity: "critical", path: [...PATH, "text"] },
  { code: "clarification_text", severity: "normalisable", path: [...CLARIFICATION_PATH, "role"] },
  {
    code: "clarification_unknown_new_holder",
    severity: "normalisable",
    path: [...CLARIFICATION_PATH, "newHolder"],
  },
  {
    code: "clarification_unknown_candidate",
    severity: "normalisable",
    path: [...CLARIFICATION_PATH, "candidates"],
  },
  { code: "clarification_duplicate", severity: "normalisable", path: [...CLARIFICATION_PATH] },
  { code: "clarification_run_cap", severity: "normalisable", path: [...CLARIFICATION_PATH] },
  {
    code: "clarification_private_source",
    severity: "normalisable",
    path: [...CLARIFICATION_PATH],
  },
  {
    code: "clarification_contains_secret_shape",
    severity: "critical",
    path: [...CLARIFICATION_PATH, "question"],
  },
];

const message = {
  handle: "s1",
  from: "m1",
  role: "tool",
  observedOn: "2026-09-12",
  context: false,
  evidenceFor: "repository",
  repositoryHandle: "r1",
  text: "[command] pnpm test\n[exit 1]",
  servingRequestOf: null,
} satisfies MemoryNewMessageSource;

describe("memoryValidationIssue", () => {
  it.each(codeCases)("carries $severity severity and its path for $code", (validationCase) => {
    expect(
      memoryValidationIssue({
        code: validationCase.code,
        path: validationCase.path,
        message: "Issue",
      }),
    ).toStrictEqual({
      code: validationCase.code,
      severity: validationCase.severity,
      path: validationCase.path,
      message: "Issue",
    });
  });

  it("grades every declared code exactly once", () => {
    expect(Object.keys(MEMORY_VALIDATION_SEVERITIES).sort()).toStrictEqual(
      codeCases.map((entry) => entry.code).sort(),
    );
  });
});

describe("dropsMemory", () => {
  it.each(codeCases)("decides whether $code survives normalisation", (validationCase) => {
    const repairedInPlace = [
      "private_source_rescoped",
      "private_source_supersede_outside",
      "quote_not_verbatim",
      "quote_contains_secret",
      "valid_until_unsupported",
      "ended_standing_valid_until",
      "due_on_unsupported",
      "tag_unsupported",
      "about_member_mismatch",
      "unknown_about_member_handle",
      "repository_about_member",
      "supersede_target_missing",
      "supersede_target_on_add",
      "salience_unknown",
      "core_salience_cap",
      "entity_name_not_in_text",
      "entity_member_mismatch",
      "entities_cap",
      "alias_not_in_text",
      "alias_pronoun",
      "relation_entity_unknown",
      "relations_cap",
    ];
    const issue = memoryValidationIssue({
      code: validationCase.code,
      path: validationCase.path,
      message: "Issue",
    });

    expect(dropsMemory(issue)).toBe(!repairedInPlace.includes(validationCase.code));
  });
});

describe("kindScopeIssues", () => {
  it("rejects a personal memory in a shared source", () => {
    const issues = kindScopeIssues({
      path: PATH,
      kind: "personal",
      scopeKind: "member",
      personalExtraction: false,
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["personal_kind_not_allowed"]);
  });

  it("keeps a personal memory in member scope only", () => {
    const issues = kindScopeIssues({
      path: PATH,
      kind: "personal",
      scopeKind: "circle",
      personalExtraction: true,
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["personal_scope"]);
  });

  it.each(["knowledge", "work_state", "decision"] as const)(
    "allows the repository kind %s",
    (kind) => {
      expect(
        kindScopeIssues({ path: PATH, kind, scopeKind: "repository", personalExtraction: false }),
      ).toStrictEqual([]);
    },
  );

  it.each(["preference", "profile", "commitment", "personal"] as const)(
    "rejects the repository kind %s",
    (kind) => {
      const issues = kindScopeIssues({
        path: PATH,
        kind,
        scopeKind: "repository",
        personalExtraction: true,
      });

      expect(issues.map((issue) => issue.code)).toContain("repository_kind");
    },
  );
});

describe("attributionIssues", () => {
  it("forces a member memory to be about its own member", () => {
    const issues = attributionIssues({
      path: PATH,
      kind: "profile",
      scopeKind: "member",
      aboutMemberHandle: "m2",
      scopeMemberHandle: "m1",
      authorHandles: ["m2"],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["about_member_mismatch"]);
  });

  it("lets a personal memory in the owner's scope be about someone else", () => {
    expect(
      attributionIssues({
        path: PATH,
        kind: "personal",
        scopeKind: "member",
        aboutMemberHandle: "m2",
        scopeMemberHandle: "m1",
        authorHandles: ["m1"],
      }),
    ).toStrictEqual([]);
  });

  it("lets a personal memory be about a person the source never names", () => {
    expect(
      attributionIssues({
        path: PATH,
        kind: "personal",
        scopeKind: "member",
        aboutMemberHandle: null,
        scopeMemberHandle: "m1",
        authorHandles: ["m1"],
      }),
    ).toStrictEqual([]);
  });

  it("keeps a repository memory impersonal", () => {
    const issues = attributionIssues({
      path: PATH,
      kind: "knowledge",
      scopeKind: "repository",
      aboutMemberHandle: "m1",
      scopeMemberHandle: null,
      authorHandles: ["m1"],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["repository_about_member"]);
  });

  it("limits third-party attribution to the durable kinds", () => {
    const issues = attributionIssues({
      path: PATH,
      kind: "preference",
      scopeKind: "circle",
      aboutMemberHandle: "m2",
      scopeMemberHandle: null,
      authorHandles: ["m1"],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["third_party_kind"]);
  });

  it("accepts a third-party profile fact", () => {
    expect(
      attributionIssues({
        path: PATH,
        kind: "profile",
        scopeKind: "circle",
        aboutMemberHandle: "m2",
        scopeMemberHandle: null,
        authorHandles: ["m1"],
      }),
    ).toStrictEqual([]);
  });

  it("accepts circle and workspace knowledge about one person the author is not", () => {
    for (const scopeKind of ["circle", "workspace"] as const) {
      expect(
        attributionIssues({
          path: PATH,
          kind: "knowledge",
          scopeKind,
          aboutMemberHandle: "m2",
          scopeMemberHandle: null,
          authorHandles: ["m1"],
        }),
      ).toStrictEqual([]);
    }
  });

  it("keeps knowledge about someone else out of their member scope", () => {
    const issues = attributionIssues({
      path: PATH,
      kind: "knowledge",
      scopeKind: "member",
      aboutMemberHandle: "m2",
      scopeMemberHandle: "m2",
      authorHandles: ["m1"],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["third_party_kind"]);
  });
});

describe("validUntilIssues", () => {
  const STANDING_TEXT = "Devin Alvarez owns the billing service at Reintersect.";

  it("allows an expiry on a work state", () => {
    expect(
      validUntilIssues({
        path: PATH,
        kind: "work_state",
        text: "Bruno St John is out of office next week.",
        validUntil: "2026-10-01",
        currentDate: "2026-09-14",
      }),
    ).toStrictEqual([]);
  });

  it("rejects an expiry on a durable kind", () => {
    const issues = validUntilIssues({
      path: PATH,
      kind: "knowledge",
      text: STANDING_TEXT,
      validUntil: "2026-10-01",
      currentDate: "2026-09-14",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["valid_until_unsupported"]);
  });

  it("rejects an expiry already in the past", () => {
    const issues = validUntilIssues({
      path: PATH,
      kind: "commitment",
      text: "Bruno St John finishes the Meilisearch reindex job by 13 September 2026.",
      validUntil: "2026-09-13",
      currentDate: "2026-09-14",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["valid_until_past"]);
  });

  it.each([
    "Devin Alvarez no longer owns the billing service as of 13 September 2026.",
    "Devin Alvarez stepped down from the billing service on 13 September 2026.",
    "Priya Natarajan hands over billing service ownership during the week of 7 September 2026.",
    "Devin Alvarez stopped owning the billing service on 13 September 2026.",
    "Devin Alvarez owned the billing service until 13 September 2026.",
  ])("keeps the end of a standing as a durable fact: %s", (text) => {
    const issues = validUntilIssues({
      path: PATH,
      kind: "profile",
      text,
      validUntil: "2026-09-13",
      currentDate: "2026-09-14",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["ended_standing_valid_until"]);
  });

  it("still rejects a past expiry on a fact that states no ended standing", () => {
    const issues = validUntilIssues({
      path: PATH,
      kind: "work_state",
      text: "Bruno St John is out of office until 13 September 2026.",
      validUntil: "2026-09-13",
      currentDate: "2026-09-14",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["valid_until_past"]);
  });

  it("still rejects a past expiry on a kind that carries no standing", () => {
    const issues = validUntilIssues({
      path: PATH,
      kind: "commitment",
      text: "Devin Alvarez no longer owns the billing service as of 13 September 2026.",
      validUntil: "2026-09-13",
      currentDate: "2026-09-14",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["valid_until_past"]);
  });

  it("leaves a standing that has not ended alone", () => {
    const issues = validUntilIssues({
      path: PATH,
      kind: "profile",
      text: STANDING_TEXT,
      validUntil: "2026-09-13",
      currentDate: "2026-09-14",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual([
      "valid_until_unsupported",
      "valid_until_past",
    ]);
  });
});

describe("dueOnIssues", () => {
  it.each(["commitment", "work_state"] as const)(
    "allows a due date on %s, past ones and none included",
    (kind) => {
      expect(dueOnIssues({ path: PATH, kind, dueOn: "2026-10-01" })).toStrictEqual([]);
      expect(dueOnIssues({ path: PATH, kind, dueOn: "2020-01-01" })).toStrictEqual([]);
      expect(dueOnIssues({ path: PATH, kind, dueOn: null })).toStrictEqual([]);
    },
  );

  it("records a due date on a kind that never carries one", () => {
    const issues = dueOnIssues({ path: PATH, kind: "knowledge", dueOn: "2026-10-01" });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["due_on_unsupported"]);
    expect(issues[0]?.path).toStrictEqual([...PATH, "dueOn"]);
    expect(dueOnIssues({ path: PATH, kind: "knowledge", dueOn: null })).toStrictEqual([]);
  });
});

describe("tagIssues", () => {
  it("keeps the answer_style tag on a preference in the owner's member scope", () => {
    expect(
      tagIssues({ path: PATH, kind: "preference", ownerMemberScope: true, tag: "answer_style" }),
    ).toStrictEqual([]);
    expect(
      tagIssues({ path: PATH, kind: "knowledge", ownerMemberScope: false, tag: null }),
    ).toStrictEqual([]);
  });

  it("records a tag outside a preference in the owner's own member scope", () => {
    const issues = tagIssues({
      path: PATH,
      kind: "knowledge",
      ownerMemberScope: true,
      tag: "answer_style",
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["tag_unsupported"]);
    expect(issues[0]?.path).toStrictEqual([...PATH, "tag"]);
    expect(
      tagIssues({ path: PATH, kind: "preference", ownerMemberScope: false, tag: "answer_style" }),
    ).toStrictEqual(issues);
  });
});

describe("supersedeIssues", () => {
  it("accepts the two shapes the flat wire allows", () => {
    expect(supersedeIssues({ path: PATH, operation: "add", supersedes: null })).toStrictEqual([]);
    expect(supersedeIssues({ path: PATH, operation: "supersede", supersedes: "e1" })).toStrictEqual(
      [],
    );
  });

  it("records a supersede that names no target", () => {
    const issues = supersedeIssues({ path: PATH, operation: "supersede", supersedes: null });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["supersede_target_missing"]);
  });

  it("records a handle on an add", () => {
    const issues = supersedeIssues({ path: PATH, operation: "add", supersedes: "e1" });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["supersede_target_on_add"]);
  });
});

describe("textIssues", () => {
  const graphless = { entities: [], relations: [] };

  it("rejects a memory that is too short", () => {
    const issues = textIssues({ path: PATH, text: "Bruno ships.", ...graphless });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["text_length"]);
  });

  it("rejects a memory that is too long", () => {
    const issues = textIssues({
      path: PATH,
      text: "word ".repeat(MEMORY_TEXT_MAX_WORDS + 1),
      ...graphless,
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["text_length"]);
  });

  it("rejects a memory carrying a credential", () => {
    const issues = textIssues({
      path: PATH,
      text: "The dev stack needs MEILI_MASTER_KEY=hunter2hunter2 before pnpm dev starts.",
      ...graphless,
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["memory_contains_secret_shape"]);
  });

  it("rejects a credential hiding in an entity name", () => {
    const issues = textIssues({
      path: PATH,
      text: "Reintersect deploys the worker from the dev branch every Thursday.",
      entities: [{ name: "ghp_0123456789abcdefghij" }],
      relations: [],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["memory_contains_secret_shape"]);
  });

  it("rejects a credential hiding in a relation", () => {
    const issues = textIssues({
      path: PATH,
      text: "Reintersect deploys the worker from the dev branch every Thursday.",
      entities: [],
      relations: [
        {
          subjectName: "Reintersect",
          relation: "deploys_with",
          objectName: "sk-0123456789abcdefghij",
        },
      ],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["memory_contains_secret_shape"]);
  });

  it("accepts an ordinary memory", () => {
    expect(
      textIssues({
        path: PATH,
        text: "Reintersect keeps PRs under 750 lines of source and splits them otherwise.",
        entities: [{ name: "Reintersect" }],
        relations: [{ subjectName: "Reintersect", relation: "caps", objectName: "pull requests" }],
      }),
    ).toStrictEqual([]);
  });
});

describe("toolEvidenceIssues", () => {
  it("rejects command-only evidence outside repository scope", () => {
    const issues = toolEvidenceIssues({
      path: PATH,
      scopeKind: "workspace",
      repositoryHandle: null,
      messages: [message],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["tool_evidence_scope"]);
  });

  it("rejects command-only evidence about another repository", () => {
    const issues = toolEvidenceIssues({
      path: PATH,
      scopeKind: "repository",
      repositoryHandle: "r2",
      messages: [message],
    });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["tool_evidence_scope"]);
  });

  it("accepts command evidence about the repository it ran in", () => {
    expect(
      toolEvidenceIssues({
        path: PATH,
        scopeKind: "repository",
        repositoryHandle: "r1",
        messages: [message],
      }),
    ).toStrictEqual([]);
  });

  it("accepts a memory that also cites a person", () => {
    expect(
      toolEvidenceIssues({
        path: PATH,
        scopeKind: "workspace",
        repositoryHandle: null,
        messages: [message, { ...message, handle: "s2", role: "person", evidenceFor: null }],
      }),
    ).toStrictEqual([]);
  });
});

describe("pageOnlySupportIssues", () => {
  const pageOnly = { inLinkedRecord: true, inOwnWords: false };
  const ownWords = { inLinkedRecord: false, inOwnWords: true };

  it("drops a memory whose every quote lies only in a linked page", () => {
    const issues = pageOnlySupportIssues({ path: PATH, supports: [pageOnly, pageOnly] });

    expect(issues.map((issue) => issue.code)).toStrictEqual(["page_only_support"]);
    expect(issues.every(dropsMemory)).toBe(true);
  });

  it("keeps a memory that also cites the person's own words", () => {
    expect(pageOnlySupportIssues({ path: PATH, supports: [pageOnly, ownWords] })).toStrictEqual([]);
  });

  it("keeps a quote the person repeats from the page", () => {
    expect(
      pageOnlySupportIssues({
        path: PATH,
        supports: [{ inLinkedRecord: true, inOwnWords: true }],
      }),
    ).toStrictEqual([]);
  });

  it("leaves a memory without support to the unsupported check", () => {
    expect(pageOnlySupportIssues({ path: PATH, supports: [] })).toStrictEqual([]);
  });
});
