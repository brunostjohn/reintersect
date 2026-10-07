import type { MemoryValidationIssue, MemoryValidationPath } from "./invariants";
import type { MemoryResolutionContext } from "./resolve";
import type { MemoryClarificationKind, MemoryClarificationWire } from "./schemas";
import { Array, Option, pipe } from "effect";
import { normalizeMemoryText } from "#store/contentHash";
import { memoryValidationIssue } from "./invariants";
import { clarificationRoleSlug } from "./normalize";
import { isPrivateSource } from "./privateSource";
import { MAX_CLARIFICATION_CANDIDATES, MAX_CLARIFICATIONS_PER_RUN } from "./schemas";
import { containsSecretShape } from "./secrets";

export interface DecodedMemoryClarification {
  readonly kind: MemoryClarificationKind;
  readonly role: string;
  readonly roleSlug: string;
  readonly newHolderMemberId: string;
  readonly candidateMemberIds: ReadonlyArray<string>;
  readonly question: string;
}

export interface DecodedMemoryClarifications {
  readonly clarifications: ReadonlyArray<DecodedMemoryClarification>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

interface ClarificationCandidate {
  readonly index: number;
  readonly clarification: Option.Option<DecodedMemoryClarification>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

const resolveMember = (context: MemoryResolutionContext, handle: string) =>
  pipe(
    Option.fromNullable(context.memberIds.get(handle)),
    Option.filter(() => Option.isSome(context.registry.resolve("member", handle))),
  );

interface DecodeClarificationOptions {
  readonly context: MemoryResolutionContext;
  readonly index: number;
  readonly item: MemoryClarificationWire;
}

const decodeClarification = ({
  context,
  index,
  item,
}: DecodeClarificationOptions): ClarificationCandidate => {
  const path: MemoryValidationPath = ["clarifications", index];
  const dropped = (issue: MemoryValidationIssue): ClarificationCandidate => ({
    index,
    clarification: Option.none(),
    issues: [issue],
  });
  const role = normalizeMemoryText(item.role);
  const question = normalizeMemoryText(item.question);
  const roleSlug = clarificationRoleSlug(role);

  if (role.length === 0 || question.length === 0 || roleSlug.length === 0) {
    return dropped(
      memoryValidationIssue({
        code: "clarification_text",
        path: [...path, "role"],
        message: "A clarification names the role and carries a question",
      }),
    );
  }

  if (containsSecretShape(role) || containsSecretShape(question)) {
    return dropped(
      memoryValidationIssue({
        code: "clarification_contains_secret_shape",
        path: [...path, "question"],
        message: "A clarification never carries a credential, key, or environment value",
      }),
    );
  }

  const newHolder = resolveMember(context, item.newHolder);

  if (Option.isNone(newHolder)) {
    return dropped(
      memoryValidationIssue({
        code: "clarification_unknown_new_holder",
        path: [...path, "newHolder"],
        message: `"${item.newHolder}" is neither a person in this source nor a member of this workspace`,
      }),
    );
  }

  if (
    isPrivateSource(context) &&
    Array.some(
      [item.newHolder, ...item.candidates],
      (handle) => !context.sourceMemberHandles.has(handle),
    )
  ) {
    return dropped(
      memoryValidationIssue({
        code: "clarification_private_source",
        path,
        message: "This source is private, so a clarification only involves people who appear in it",
      }),
    );
  }

  const unknown = Array.filter(item.candidates, (handle) =>
    Option.isNone(resolveMember(context, handle)),
  );

  return {
    index,
    clarification: Option.some({
      kind: item.kind,
      role,
      roleSlug,
      newHolderMemberId: newHolder.value,
      candidateMemberIds: pipe(
        item.candidates,
        Array.filter((handle) => handle !== item.newHolder),
        Array.filterMap((handle) => resolveMember(context, handle)),
        Array.dedupe,
        Array.take(MAX_CLARIFICATION_CANDIDATES),
      ),
      question,
    }),
    issues: Array.map(unknown, (handle) =>
      memoryValidationIssue({
        code: "clarification_unknown_candidate",
        path: [...path, "candidates"],
        message: `"${handle}" is neither a person in this source nor a member of this workspace, so it is left out`,
      }),
    ),
  };
};

const clarificationKey = ({ kind, newHolderMemberId, roleSlug }: DecodedMemoryClarification) =>
  `${kind}:${newHolderMemberId}:${roleSlug}`;

interface ClarificationSelection {
  readonly kept: ReadonlyArray<DecodedMemoryClarification>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
  readonly seen: ReadonlySet<string>;
}

const EMPTY_SELECTION: ClarificationSelection = {
  kept: [],
  issues: [],
  seen: new Set<string>(),
};

const select = (
  selection: ClarificationSelection,
  {
    clarification,
    index,
  }: { readonly clarification: DecodedMemoryClarification; readonly index: number },
): ClarificationSelection => {
  const key = clarificationKey(clarification);
  const path: MemoryValidationPath = ["clarifications", index];

  if (selection.seen.has(key)) {
    return {
      ...selection,
      issues: [
        ...selection.issues,
        memoryValidationIssue({
          code: "clarification_duplicate",
          path,
          message: `A clarification about ${clarification.role} was already asked in this run`,
        }),
      ],
    };
  }

  if (selection.kept.length >= MAX_CLARIFICATIONS_PER_RUN) {
    return {
      ...selection,
      seen: new Set([...selection.seen, key]),
      issues: [
        ...selection.issues,
        memoryValidationIssue({
          code: "clarification_run_cap",
          path,
          message: `At most ${MAX_CLARIFICATIONS_PER_RUN} clarifications are asked per run`,
        }),
      ],
    };
  }

  return {
    kept: [...selection.kept, clarification],
    issues: selection.issues,
    seen: new Set([...selection.seen, key]),
  };
};

export interface DecodeMemoryClarificationsOptions {
  readonly context: MemoryResolutionContext;
  readonly items: ReadonlyArray<MemoryClarificationWire>;
}

export const decodeMemoryClarifications = ({
  context,
  items,
}: DecodeMemoryClarificationsOptions): DecodedMemoryClarifications => {
  const decoded = Array.map(items, (item, index) => decodeClarification({ context, index, item }));
  const selection = pipe(
    decoded,
    Array.filterMap(({ clarification, index }) =>
      Option.map(clarification, (resolved) => ({ clarification: resolved, index })),
    ),
    Array.reduce(EMPTY_SELECTION, select),
  );

  return {
    clarifications: selection.kept,
    issues: [...Array.flatMap(decoded, (entry) => entry.issues), ...selection.issues],
  };
};
