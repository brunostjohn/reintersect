import type { MemoryKind } from "#schema/kind";
import type { MemoryScopeKind } from "#schema/scope";
import type { MemoryNewMessageSource } from "#source/types";
import type { MemoryOperationWire } from "./schemas";
import type { SecretScanEntity, SecretScanRelation } from "./secrets";
import { Array, Option } from "effect";
import { EXPIRING_MEMORY_KINDS, REPOSITORY_MEMORY_KINDS } from "#schema/kind";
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
  repository_kind: "repairable",
  tool_evidence_scope: "repairable",
  supersede_scope_mismatch: "repairable",
  supersede_target_retired: "repairable",
  supersede_duplicate_target: "repairable",
  member_supersede_not_allowed: "repairable",
  third_party_kind: "repairable",
  unsupported_memory: "repairable",
  quote_not_verbatim: "normalisable",
  quote_contains_secret: "normalisable",
  valid_until_unsupported: "normalisable",
  valid_until_past: "normalisable",
  about_member_mismatch: "normalisable",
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
  memory_contains_secret_shape: "critical",
} as const satisfies Record<string, MemoryValidationSeverity>;

export type MemoryValidationCode = keyof typeof MEMORY_VALIDATION_SEVERITIES;

const REPAIRED_IN_PLACE_CODES = [
  "quote_not_verbatim",
  "quote_contains_secret",
  "valid_until_unsupported",
  "about_member_mismatch",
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
  ...(!Array.contains(THIRD_PARTY_MEMORY_KINDS, kind) &&
  Option.match(
    Option.fromNullable(effectiveAboutHandle({ scopeKind, aboutMemberHandle, scopeMemberHandle })),
    { onNone: () => false, onSome: (handle) => !Array.contains(authorHandles, handle) },
  )
    ? [
        memoryValidationIssue({
          code: "third_party_kind",
          path: [...path, "kind"],
          message: `A memory about someone else uses ${Array.join(THIRD_PARTY_MEMORY_KINDS, ", ")} only`,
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

export interface MemoryValidUntilInvariantOptions {
  readonly path: MemoryValidationPath;
  readonly kind: MemoryKind;
  readonly validUntil: string | null;
  readonly currentDate: string;
}

export const validUntilIssues = ({
  path,
  kind,
  validUntil,
  currentDate,
}: MemoryValidUntilInvariantOptions) => [
  ...(validUntil !== null && !Array.contains(EXPIRING_MEMORY_KINDS, kind)
    ? [
        memoryValidationIssue({
          code: "valid_until_unsupported",
          path: [...path, "validUntil"],
          message: `Only ${Array.join(EXPIRING_MEMORY_KINDS, " and ")} memories expire`,
        }),
      ]
    : []),
  ...(validUntil !== null && validUntil < currentDate
    ? [
        memoryValidationIssue({
          code: "valid_until_past",
          path: [...path, "validUntil"],
          message: "An expiry date in the past cannot be recorded",
        }),
      ]
    : []),
];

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
