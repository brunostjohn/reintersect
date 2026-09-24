import type { MemoryExtractionSource } from "#source/types";
import type { MemoryClarificationWire } from "./schemas";
import { Array, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { decodeMemoryClarifications } from "./clarifications";
import { createMemoryHandleRegistry } from "./handles";
import { clarificationRoleSlug } from "./normalize";
import { createMemoryResolutionContext } from "./resolve";
import { MemoryClarificationWireSchema } from "./schemas";

const source = {
  mode: { personalExtraction: false, sourceKind: "circle_conversation" },
  currentDate: "2026-09-23",
  workspace: { name: "Reintersect", profile: null },
  people: [
    { handle: "m1", name: "Bruno St John", isOwner: true },
    { handle: "m2", name: "Devin Alvarez", isOwner: false },
    { handle: "m3", name: "Fabia Moreno", isOwner: false },
  ],
  peopleProfiles: [],
  members: [{ handle: "m4", name: "Austin Fell" }],
  circles: [{ handle: "c1", name: "Platform", isPrimary: true, profile: null }],
  repositories: [],
  existingMemories: [],
  priorMessages: [],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-23",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "Fabia takes over billing from today.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: "organization_1",
    members: [
      { handle: "m1", memberId: "member_1" },
      { handle: "m2", memberId: "member_2" },
      { handle: "m3", memberId: "member_3" },
      { handle: "m4", memberId: "member_4" },
    ],
    circleIds: [{ handle: "c1", teamId: "team_1" }],
    repositoryIds: [],
    memoryIds: [],
    messageIds: [
      {
        handle: "s1",
        kind: "post",
        postId: "post_1",
        authorMemberId: "member_1",
      },
    ],
  },
} satisfies MemoryExtractionSource;

const context = createMemoryResolutionContext({
  source,
  registry: createMemoryHandleRegistry(source),
  identities: source.identities,
});

const clarification = (overrides: Record<string, unknown> = {}): MemoryClarificationWire =>
  Schema.decodeUnknownSync(MemoryClarificationWireSchema)({
    kind: "role_handover",
    role: "billing",
    newHolder: "m3",
    candidates: ["m1", "m2"],
    question:
      "You wrote that Fabia takes over billing. Who is handing it over, you or someone else?",
    ...overrides,
  });

const decode = (items: ReadonlyArray<MemoryClarificationWire>) =>
  decodeMemoryClarifications({ context, items });

const codes = (issues: ReadonlyArray<{ readonly code: string }>) =>
  Array.map(issues, (issue) => issue.code);

describe("decodeMemoryClarifications", () => {
  it("resolves the new holder and the candidates to member ids", () => {
    const result = decode([clarification()]);

    expect(result.issues).toStrictEqual([]);
    expect(result.clarifications).toStrictEqual([
      {
        kind: "role_handover",
        role: "billing",
        roleSlug: "billing",
        newHolderMemberId: "member_3",
        candidateMemberIds: ["member_1", "member_2"],
        question:
          "You wrote that Fabia takes over billing. Who is handing it over, you or someone else?",
      },
    ]);
  });

  it("drops a clarification whose new holder answers to nobody", () => {
    const result = decode([clarification({ newHolder: "m9" })]);

    expect(result.clarifications).toStrictEqual([]);
    expect(codes(result.issues)).toStrictEqual(["clarification_unknown_new_holder"]);
  });

  it("resolves a new holder who is only a member of the workspace", () => {
    const result = decode([clarification({ newHolder: "m4", candidates: [] })]);

    expect(result.issues).toStrictEqual([]);
    expect(result.clarifications[0]?.newHolderMemberId).toBe("member_4");
    expect(result.clarifications[0]?.candidateMemberIds).toStrictEqual([]);
  });

  it("resolves a candidate who is only a member of the workspace", () => {
    const result = decode([clarification({ candidates: ["m4", "m2"] })]);

    expect(result.issues).toStrictEqual([]);
    expect(result.clarifications[0]?.candidateMemberIds).toStrictEqual(["member_4", "member_2"]);
  });

  it("keeps the clarification and leaves out a candidate nobody answers to", () => {
    const result = decode([clarification({ candidates: ["m2", "m7"] })]);

    expect(codes(result.issues)).toStrictEqual(["clarification_unknown_candidate"]);
    expect(result.clarifications[0]?.candidateMemberIds).toStrictEqual(["member_2"]);
  });

  it("never lists the new holder as the person handing the role over", () => {
    const result = decode([clarification({ candidates: ["m3", "m2"] })]);

    expect(result.issues).toStrictEqual([]);
    expect(result.clarifications[0]?.candidateMemberIds).toStrictEqual(["member_2"]);
  });

  it("drops a clarification carrying a credential", () => {
    const result = decode([
      clarification({ question: "Is ghp_0123456789abcdefghij still the billing token owner?" }),
    ]);

    expect(result.clarifications).toStrictEqual([]);
    expect(codes(result.issues)).toStrictEqual(["clarification_contains_secret_shape"]);
  });

  it("drops a clarification whose role carries no slug", () => {
    const result = decode([clarification({ role: "!!!" })]);

    expect(result.clarifications).toStrictEqual([]);
    expect(codes(result.issues)).toStrictEqual(["clarification_text"]);
  });

  it("asks once per role and caps the run at two questions", () => {
    const result = decode([
      clarification(),
      clarification({ role: "Billing" }),
      clarification({ role: "payment reviews" }),
      clarification({ role: "release notes" }),
    ]);

    expect(codes(result.issues)).toStrictEqual([
      "clarification_duplicate",
      "clarification_run_cap",
    ]);
    expect(Array.map(result.clarifications, ({ role }) => role)).toStrictEqual([
      "billing",
      "payment reviews",
    ]);
  });
});

describe("clarificationRoleSlug", () => {
  it("folds a role into a slug a job id can carry", () => {
    expect(clarificationRoleSlug("Payment reviews")).toBe("payment-reviews");
    expect(clarificationRoleSlug("  billing   ")).toBe("billing");
    expect(clarificationRoleSlug("the Stripe / billing thing")).toBe("the-stripe-billing-thing");
    expect(clarificationRoleSlug("!!!")).toBe("");
  });

  it("clips a long role and leaves no trailing separator", () => {
    expect(clarificationRoleSlug("reviewer of record for every payment change")).toBe(
      "reviewer-of-record-for-every-pay",
    );
  });
});
