import type { MemoryKind } from "#schema/kind";
import type { MemoryTag } from "#schema/memory";
import type { MemoryScopeKind } from "#schema/scope";
import type { MemoryNewMessageSource } from "#source/types";
import type { MemoryOperationWire } from "./schemas";
import type { SecretScanEntity, SecretScanRelation } from "./secrets";
import { Array, Option } from "effect";
import { DUE_MEMORY_KINDS, EXPIRING_MEMORY_KINDS, REPOSITORY_MEMORY_KINDS } from "#schema/kind";
import { wordCount } from "./normalize";
import { MEMORY_TEXT_MAX_WORDS, MEMORY_TEXT_MIN_WORDS } from "./schemas";
import { containsMemorySecretShape } from "./secrets";

export type MemoryValidationSeverity = "repairable" | "normalisable" | "critical";

export const MEMORY_VALIDATION_SEVERITIES = {
  unknown_member_handle: "repairable",
  unknown_circle_handle: "repairable",
  unknown_repository_handle: "repairable",
  unknown_memory_handle: "repairable",
  unknown_message_handle: "repairable",
  personal_kind_not_allowed: "repairable",
  personal_scope: "repairable",
  circle_not_allowed: "repairable",
  repository_not_allowed: "repairable",
  private_source_scope: "repairable",
  repository_kind: "repairable",
  tool_evidence_scope: "repairable",
  supersede_scope_mismatch: "repairable",
  supersede_target_retired: "repairable",
  supersede_duplicate_target: "repairable",
  member_supersede_not_allowed: "repairable",
  third_party_kind: "repairable",
  unsupported_memory: "repairable",
  page_only_support: "normalisable",
  private_source_rescoped: "normalisable",
  private_source_dropped: "normalisable",
  private_source_supersede_outside: "normalisable",
  quote_not_verbatim: "normalisable",
  quote_contains_secret: "normalisable",
  valid_until_unsupported: "normalisable",
  valid_until_past: "normalisable",
  ended_standing_valid_until: "normalisable",
  due_on_unsupported: "normalisable",
  tag_unsupported: "normalisable",
  about_member_mismatch: "normalisable",
  unknown_about_member_handle: "normalisable",
  repository_about_member: "normalisable",
  duplicate_in_batch: "normalisable",
  duplicate_of_existing: "normalisable",
  blocked_by_forget: "normalisable",
  text_length: "normalisable",
  run_cap: "normalisable",
  repository_cap: "normalisable",
  scope_cap: "normalisable",
  supersede_target_missing: "normalisable",
  supersede_target_on_add: "normalisable",
  salience_unknown: "normalisable",
  core_salience_cap: "normalisable",
  entity_name_not_in_text: "normalisable",
  entity_member_mismatch: "normalisable",
  entities_cap: "normalisable",
  alias_not_in_text: "normalisable",
  alias_pronoun: "normalisable",
  relation_entity_unknown: "normalisable",
  relations_cap: "normalisable",
  clarification_text: "normalisable",
  clarification_unknown_new_holder: "normalisable",
  clarification_unknown_candidate: "normalisable",
  clarification_duplicate: "normalisable",
  clarification_run_cap: "normalisable",
  clarification_private_source: "normalisable",
  memory_contains_secret_shape: "critical",
  clarification_contains_secret_shape: "critical",
} as const satisfies Record<string, MemoryValidationSeverity>;

export type MemoryValidationCode = keyof typeof MEMORY_VALIDATION_SEVERITIES;

const REPAIRED_IN_PLACE_CODES = [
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
] as const satisfies ReadonlyArray<MemoryValidationCode>;

const THIRD_PARTY_MEMORY_KINDS = [
  "profile",
  "work_state",
  "commitment",
  "decision",
] as const satisfies ReadonlyArray<MemoryKind>;

const SHARED_SUBJECT_MEMORY_KINDS = [
  ...THIRD_PARTY_MEMORY_KINDS,
  "knowledge",
] as const satisfies ReadonlyArray<MemoryKind>;

export const SUBJECT_ROLE_MEMORY_KINDS = [
  "profile",
  "work_state",
  "knowledge",
  "decision",
] as const satisfies ReadonlyArray<MemoryKind>;

const subjectKinds = (scopeKind: MemoryScopeKind) =>
  scopeKind === "member" ? THIRD_PARTY_MEMORY_KINDS : SHARED_SUBJECT_MEMORY_KINDS;

export interface SubjectRoleSupersedeOptions {
  readonly scopeKind: MemoryScopeKind;
  readonly subject: string | null;
  readonly targetKind: MemoryKind;
  readonly targetMember: string | null;
}

export const supersedesSubjectRoleFact = ({
  scopeKind,
  subject,
  targetKind,
  targetMember,
}: SubjectRoleSupersedeOptions) =>
  (scopeKind === "circle" || scopeKind === "workspace") &&
  subject !== null &&
  subject === targetMember &&
  Array.contains(SUBJECT_ROLE_MEMORY_KINDS, targetKind);

export type MemoryValidationPath = ReadonlyArray<string | number>;

export interface MemoryValidationIssue {
  readonly code: MemoryValidationCode;
  readonly severity: MemoryValidationSeverity;
  readonly path: MemoryValidationPath;
  readonly message: string;
}

export interface MemoryValidationIssueOptions {
  readonly code: MemoryValidationCode;
  readonly path: MemoryValidationPath;
  readonly message: string;
}

export const memoryValidationIssue = ({
  code,
  path,
  message,
}: MemoryValidationIssueOptions): MemoryValidationIssue => ({
  code,
  severity: MEMORY_VALIDATION_SEVERITIES[code],
  path,
  message,
});

const issueWhen = (when: boolean, options: MemoryValidationIssueOptions) =>
  when ? [memoryValidationIssue(options)] : [];

export const dropsMemory = (issue: MemoryValidationIssue) =>
  !Array.contains(REPAIRED_IN_PLACE_CODES, issue.code);

export const isRepairableIssue = (issue: MemoryValidationIssue) => issue.severity === "repairable";

export interface MemoryKindScopeInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly kind: MemoryKind;
  readonly scopeKind: MemoryScopeKind;
  readonly personalExtraction: boolean;
}

export const kindScopeIssues = ({
  path,
  kind,
  scopeKind,
  personalExtraction,
}: MemoryKindScopeInvariantOptions) => [
  ...(kind === "personal" && !personalExtraction
    ? [
        memoryValidationIssue({
          code: "personal_kind_not_allowed",
          path: [...path, "kind"],
          message: "This source does not allow personal memories",
        }),
      ]
    : []),
  ...(kind === "personal" && scopeKind !== "member"
    ? [
        memoryValidationIssue({
          code: "personal_scope",
          path: [...path, "scope"],
          message: "Personal memories only ever use member scope",
        }),
      ]
    : []),
  ...(scopeKind === "repository" && !Array.contains(REPOSITORY_MEMORY_KINDS, kind)
    ? [
        memoryValidationIssue({
          code: "repository_kind",
          path: [...path, "kind"],
          message: `Repository memories use ${Array.join(REPOSITORY_MEMORY_KINDS, ", ")} only`,
        }),
      ]
    : []),
];

export interface MemoryAttributionInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly kind: MemoryKind;
  readonly scopeKind: MemoryScopeKind;
  readonly aboutMemberHandle: string | null;
  readonly scopeMemberHandle: string | null;
  readonly authorHandles: ReadonlyArray<string>;
}

const effectiveAboutHandle = ({
  scopeKind,
  aboutMemberHandle,
  scopeMemberHandle,
}: Omit<MemoryAttributionInvariantOptions, "path" | "kind" | "authorHandles">) => {
  if (scopeKind === "member") return scopeMemberHandle;
  if (scopeKind === "repository") return null;

  return aboutMemberHandle;
};

export const attributionIssues = ({
  path,
  kind,
  scopeKind,
  aboutMemberHandle,
  scopeMemberHandle,
  authorHandles,
}: MemoryAttributionInvariantOptions) => [
  ...(scopeKind === "repository" && aboutMemberHandle !== null
    ? [
        memoryValidationIssue({
          code: "repository_about_member",
          path: [...path, "aboutMember"],
          message: "Repository memories are never about a person",
        }),
      ]
    : []),
  ...(scopeKind === "member" && kind !== "personal" && aboutMemberHandle !== scopeMemberHandle
    ? [
        memoryValidationIssue({
          code: "about_member_mismatch",
          path: [...path, "aboutMember"],
          message: "A member memory is about the person who owns the scope",
        }),
      ]
    : []),
  ...(!Array.contains(subjectKinds(scopeKind), kind) &&
  Option.match(
    Option.fromNullable(effectiveAboutHandle({ scopeKind, aboutMemberHandle, scopeMemberHandle })),
    { onNone: () => false, onSome: (handle) => !Array.contains(authorHandles, handle) },
  )
    ? [
        memoryValidationIssue({
          code: "third_party_kind",
          path: [...path, "kind"],
          message: `A memory about someone else uses ${Array.join(subjectKinds(scopeKind), ", ")} only`,
        }),
      ]
    : []),
];

export interface MemorySupersedeInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly operation: MemoryOperationWire;
  readonly supersedes: string | null;
}

export const supersedeIssues = ({
  path,
  operation,
  supersedes,
}: MemorySupersedeInvariantOptions) => [
  ...(operation === "supersede" && supersedes === null
    ? [
        memoryValidationIssue({
          code: "supersede_target_missing",
          path: [...path, "supersedes"],
          message: "A supersede names the memory it replaces, so this one is recorded as an add",
        }),
      ]
    : []),
  ...(operation === "add" && supersedes !== null
    ? [
        memoryValidationIssue({
          code: "supersede_target_on_add",
          path: [...path, "supersedes"],
          message: "An add replaces nothing, so the memory handle it named is dropped",
        }),
      ]
    : []),
];

const STANDING_PHRASE =
  /\b(?:own(?:s|ed|ing)?|owner|ownership|maintain(?:s|ed|ing)?|maintainer|on call|review(?:s|ed|ing)?|reviewer|signs? off|signed off|lead(?:s|ing)?|led|contact for|point of contact|decid(?:es|ed)|decision maker|responsible for|responsibility for)\b/iu;

const STANDING_ENDED_PHRASE =
  /\b(?:no longer|stepp?(?:ed|s|ing) down|st(?:ood|ands?) down|hand(?:s|ed|ing)? (?:over|off)|handover|relinquish(?:ed|es))\b/iu;

const STANDING_LEFT_PHRASE = /\b(?:stopp?(?:ed|s)|ceas(?:ed|es)|gave up|gives up|came off)\b/iu;

const RETIRED_STANDING_PHRASE =
  /\b(?:owned|maintained|led|reviewed|was on call|was the (?:owner|maintainer|lead|reviewer|contact)|was responsible)\b[^.]*\buntil\b/iu;

export interface EndedStandingOptions {
  readonly kind: MemoryKind;
  readonly text: string;
  readonly validUntil: string | null;
  readonly currentDate: string;
}

export const endsSubjectRoleStanding = ({
  kind,
  text,
  validUntil,
  currentDate,
}: EndedStandingOptions) =>
  validUntil !== null &&
  validUntil < currentDate &&
  Array.contains(SUBJECT_ROLE_MEMORY_KINDS, kind) &&
  (STANDING_ENDED_PHRASE.test(text) ||
    RETIRED_STANDING_PHRASE.test(text) ||
    (STANDING_LEFT_PHRASE.test(text) && STANDING_PHRASE.test(text)));

export interface MemoryValidUntilInvariantOptions extends EndedStandingOptions {
  readonly path: MemoryValidationPath;
}

export const validUntilIssues = ({
  path,
  kind,
  text,
  validUntil,
  currentDate,
}: MemoryValidUntilInvariantOptions) =>
  endsSubjectRoleStanding({ kind, text, validUntil, currentDate })
    ? [
        memoryValidationIssue({
          code: "ended_standing_valid_until",
          path: [...path, "validUntil"],
          message:
            "The end of a standing is a durable fact, so this memory is recorded without an expiry",
        }),
      ]
    : [
        ...issueWhen(validUntil !== null && !Array.contains(EXPIRING_MEMORY_KINDS, kind), {
          code: "valid_until_unsupported",
          path: [...path, "validUntil"],
          message: `Only ${Array.join(EXPIRING_MEMORY_KINDS, " and ")} memories expire`,
        }),
        ...issueWhen(validUntil !== null && validUntil < currentDate, {
          code: "valid_until_past",
          path: [...path, "validUntil"],
          message: "An expiry date in the past cannot be recorded",
        }),
      ];

export interface MemoryDueOnInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly kind: MemoryKind;
  readonly dueOn: string | null;
}

export const dueOnIssues = ({ path, kind, dueOn }: MemoryDueOnInvariantOptions) =>
  issueWhen(dueOn !== null && !Array.contains(DUE_MEMORY_KINDS, kind), {
    code: "due_on_unsupported",
    path: [...path, "dueOn"],
    message:
      "Only commitment and work_state memories carry a due date, so this one is recorded without it",
  });

export interface MemoryTagInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly kind: MemoryKind;
  readonly ownerMemberScope: boolean;
  readonly tag: MemoryTag | null;
}

export const memoryTagSurvives = ({
  kind,
  ownerMemberScope,
}: Omit<MemoryTagInvariantOptions, "path" | "tag">) => kind === "preference" && ownerMemberScope;

export const tagIssues = ({ path, kind, ownerMemberScope, tag }: MemoryTagInvariantOptions) =>
  issueWhen(tag !== null && !memoryTagSurvives({ kind, ownerMemberScope }), {
    code: "tag_unsupported",
    path: [...path, "tag"],
    message:
      "Only a preference in the owner's own member scope carries a tag, so this one is recorded without it",
  });

export interface MemoryTextInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly text: string;
  readonly entities: ReadonlyArray<SecretScanEntity>;
  readonly relations: ReadonlyArray<SecretScanRelation>;
}

export const textIssues = ({ path, text, entities, relations }: MemoryTextInvariantOptions) => {
  const words = wordCount(text);

  return [
    ...(containsMemorySecretShape({ text, entities, relations })
      ? [
          memoryValidationIssue({
            code: "memory_contains_secret_shape",
            path: [...path, "text"],
            message: "A memory never carries a credential, key, or environment value",
          }),
        ]
      : []),
    ...(words < MEMORY_TEXT_MIN_WORDS || words > MEMORY_TEXT_MAX_WORDS
      ? [
          memoryValidationIssue({
            code: "text_length",
            path: [...path, "text"],
            message: `A memory runs ${MEMORY_TEXT_MIN_WORDS} to ${MEMORY_TEXT_MAX_WORDS} words`,
          }),
        ]
      : []),
  ];
};

export interface MemoryToolEvidenceInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly scopeKind: MemoryScopeKind;
  readonly repositoryHandle: string | null;
  readonly messages: ReadonlyArray<MemoryNewMessageSource>;
}

export const toolEvidenceIssues = ({
  path,
  scopeKind,
  repositoryHandle,
  messages,
}: MemoryToolEvidenceInvariantOptions) => {
  const evidenceOnly =
    Array.isNonEmptyReadonlyArray(messages) &&
    Array.every(messages, (message) => message.evidenceFor === "repository");
  const groundedInScope =
    scopeKind === "repository" &&
    Array.some(messages, (message) => message.repositoryHandle === repositoryHandle);

  return evidenceOnly && !groundedInScope
    ? [
        memoryValidationIssue({
          code: "tool_evidence_scope",
          path: [...path, "scope"],
          message: "Command output only supports a memory about the repository it ran in",
        }),
      ]
    : [];
};

export interface MemoryQuoteSupport {
  readonly inLinkedRecord: boolean;
  readonly inOwnWords: boolean;
}

export interface MemoryPageOnlySupportOptions {
  readonly path: MemoryValidationPath;
  readonly supports: ReadonlyArray<MemoryQuoteSupport>;
}

export const pageOnlySupportIssues = ({ path, supports }: MemoryPageOnlySupportOptions) =>
  issueWhen(
    Array.isNonEmptyReadonlyArray(supports) &&
      Array.every(supports, ({ inLinkedRecord, inOwnWords }) => inLinkedRecord && !inOwnWords),
    {
      code: "page_only_support",
      path: [...path, "sources"],
      message:
        "A shared link is context, so a memory needs the person's own words and not only the linked page",
    },
  );
