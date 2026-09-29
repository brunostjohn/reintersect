import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { DecidedDecisionExtractionFields } from "./schemas";
import { Array, HashSet, Option } from "effect";
import { isAppMember } from "#conversation/types";
import { makeDecisionValidationIssue } from "#shared/validation";

type AttributedNode =
  | DecidedDecisionExtractionFields["decision"]
  | DecidedDecisionExtractionFields["goals"][number]
  | DecidedDecisionExtractionFields["evidence"][number]
  | DecidedDecisionExtractionFields["options"][number]
  | DecidedDecisionExtractionFields["unresolvedQuestions"][number];

const issue = (
  code: DecisionValidationIssue["code"],
  path: DecisionValidationPath,
  message: string,
) => makeDecisionValidationIssue({ code, path, message });

const unknownReference = (path: DecisionValidationPath) =>
  issue("unknown_reference", path, "Unknown reference");

const uniqueIdIssue = (collection: string, items: readonly { readonly id: string }[]) =>
  HashSet.size(HashSet.fromIterable(Array.map(items, (item) => item.id))) === items.length
    ? []
    : [issue("duplicate_id", [collection], "Item IDs must be unique")];

const subsetIssues = (
  path: DecisionValidationPath,
  values: readonly string[],
  references: HashSet.HashSet<string>,
) =>
  Array.filterMap(values, (value, index) =>
    HashSet.has(references, value)
      ? Option.none()
      : Option.some(unknownReference([...path, index])),
  );

const attributionIssue = (
  path: DecisionValidationPath,
  item: AttributedNode,
  memberIds: HashSet.HashSet<string>,
) => [
  ...Array.filterMap(item.contributors, (contributor, index) =>
    HashSet.has(memberIds, contributor.memberId)
      ? Option.none()
      : Option.some(unknownReference([...path, "contributors", index, "memberId"])),
  ),
  ...(HashSet.size(HashSet.fromIterable(Array.map(item.contributors, (c) => c.memberId))) ===
  item.contributors.length
    ? []
    : [
        issue(
          "contributor",
          [...path, "contributors"],
          "A member may contribute to a node only once",
        ),
      ]),
];

const attributionIssues = (
  collection: string,
  items: readonly AttributedNode[],
  memberIds: HashSet.HashSet<string>,
) => Array.flatMap(items, (item, index) => attributionIssue([collection, index], item, memberIds));

export const decidedExtractionInvariants = (extraction: DecidedDecisionExtractionFields) => {
  const memberIds = HashSet.fromIterable(
    Array.map(extraction.members, (member) => member.memberId),
  );
  const appMemberIds = HashSet.fromIterable(
    Array.filterMap(extraction.members, (member) =>
      isAppMember(member) ? Option.some(member.memberId) : Option.none(),
    ),
  );
  const goalIds = HashSet.fromIterable(Array.map(extraction.goals, (item) => item.id));
  const evidenceIds = HashSet.fromIterable(Array.map(extraction.evidence, (item) => item.id));

  return [
    ...(HashSet.size(memberIds) === extraction.members.length
      ? []
      : [issue("duplicate_id", ["members"], "Member IDs must be unique")]),
    ...uniqueIdIssue("goals", extraction.goals),
    ...uniqueIdIssue("entities", extraction.entities),
    ...uniqueIdIssue("evidence", extraction.evidence),
    ...uniqueIdIssue("options", extraction.options),
    ...uniqueIdIssue("unresolvedQuestions", extraction.unresolvedQuestions),
    ...subsetIssues(["decision", "evidenceIds"], extraction.decision.evidenceIds, evidenceIds),
    ...subsetIssues(["decision", "goalIds"], extraction.decision.goalIds, goalIds),
    ...Array.flatMap(extraction.options, (option, index) => {
      if (option.disposition === "chosen") return [];

      return [
        ...subsetIssues(
          ["options", index, "reasonEvidenceIds"],
          option.reasonEvidenceIds,
          evidenceIds,
        ),
        ...(option.dispositionReason === null && option.dispositionSources.length > 0
          ? [
              issue(
                "extraction_invariant",
                ["options", index, "dispositionReason"],
                "Disposition sources require the reason they support",
              ),
            ]
          : []),
        ...(option.dispositionReason !== null && option.dispositionSources.length === 0
          ? [
              issue(
                "extraction_invariant",
                ["options", index, "dispositionSources"],
                "A disposition reason requires supporting sources",
              ),
            ]
          : []),
      ];
    }),
    ...Array.flatMap(extraction.goals, (goal, index) => [
      ...(goal.successCriteria !== null && goal.successCriteriaSources === null
        ? [
            issue(
              "success_criteria",
              ["goals", index, "successCriteriaSources"],
              "Success criteria require the messages that state them",
            ),
          ]
        : []),
      ...(goal.successCriteria === null && goal.successCriteriaSources !== null
        ? [
            issue(
              "success_criteria",
              ["goals", index, "successCriteriaSources"],
              "Success criteria evidence requires its wording",
            ),
          ]
        : []),
    ]),
    ...attributionIssue(["decision"], extraction.decision, memberIds),
    ...attributionIssues("goals", extraction.goals, memberIds),
    ...attributionIssues("evidence", extraction.evidence, memberIds),
    ...attributionIssues("options", extraction.options, memberIds),
    ...attributionIssues("unresolvedQuestions", extraction.unresolvedQuestions, memberIds),
    ...Array.flatMap(extraction.actionItems, (item, index) => [
      ...(HashSet.has(memberIds, item.ownerMemberId)
        ? []
        : [unknownReference(["actionItems", index, "ownerMemberId"])]),
      ...(HashSet.has(appMemberIds, item.ownerMemberId)
        ? [
            issue(
              "ownership_mismatch",
              ["actionItems", index, "ownerMemberId"],
              "Apps cannot own action items",
            ),
          ]
        : []),
      ...(item.assignedByMemberId === null || HashSet.has(memberIds, item.assignedByMemberId)
        ? []
        : [unknownReference(["actionItems", index, "assignedByMemberId"])]),
    ]),
    ...Array.filterMap(extraction.relatedMembers, (item, index) =>
      HashSet.has(memberIds, item.memberId)
        ? Option.none()
        : Option.some(unknownReference(["relatedMembers", index, "memberId"])),
    ),
  ];
};
