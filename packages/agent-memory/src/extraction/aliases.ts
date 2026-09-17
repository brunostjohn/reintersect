import type { MemoryEntityAliasWrite } from "#schema/operations";
import type { MemoryScopeKind } from "#schema/scope";
import type { MemoryValidationIssue, MemoryValidationPath } from "./invariants";
import { Array as EffectArray, HashSet, pipe } from "effect";
import { entityCharacterFold, MAX_ALIASES_PER_ENTITY, normalizeEntityName } from "#schema/entity";
import { memoryValidationIssue } from "./invariants";

const POSSESSIVE_ALIAS = /^(my|our)\s/u;

const PRONOUN_ALIASES = HashSet.make(
  "i",
  "me",
  "my",
  "mine",
  "myself",
  "we",
  "us",
  "our",
  "ours",
  "you",
  "your",
  "yours",
  "he",
  "him",
  "his",
  "she",
  "her",
  "hers",
  "they",
  "them",
  "their",
  "theirs",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "here",
  "there",
  "who",
  "whom",
  "which",
  "what",
);

export interface ResolveEntityAliasesOptions {
  readonly aliases: ReadonlyArray<string>;
  readonly canonicalNormalized: string;
  readonly path: MemoryValidationPath;
  readonly scopeKind: MemoryScopeKind;
  readonly sourceHaystack: string;
}

export interface ResolvedEntityAliases {
  readonly aliases: ReadonlyArray<MemoryEntityAliasWrite>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

const aliasAllowed = ({
  alias,
  canonicalNormalized,
  scopeKind,
  sourceHaystack,
}: {
  readonly alias: string;
  readonly canonicalNormalized: string;
  readonly scopeKind: MemoryScopeKind;
  readonly sourceHaystack: string;
}) =>
  alias.length > 0 &&
  alias !== canonicalNormalized &&
  sourceHaystack.includes(alias) &&
  (scopeKind === "member" || !POSSESSIVE_ALIAS.test(alias));

export const resolveEntityAliases = ({
  aliases,
  canonicalNormalized,
  path,
  scopeKind,
  sourceHaystack,
}: ResolveEntityAliasesOptions): ResolvedEntityAliases => {
  const haystack = entityCharacterFold(sourceHaystack);
  const checked = EffectArray.map(aliases, (alias, index) => {
    const normalized = normalizeEntityName(alias);
    const pronoun = HashSet.has(PRONOUN_ALIASES, normalized);

    return {
      index,
      write: { alias: alias.trim(), normalized },
      pronoun,
      allowed:
        !pronoun &&
        aliasAllowed({
          alias: normalized,
          canonicalNormalized,
          scopeKind,
          sourceHaystack: haystack,
        }),
    };
  });
  const dropped = EffectArray.filter(checked, ({ allowed }) => !allowed);
  const kept = pipe(
    checked,
    EffectArray.filter(({ allowed }) => allowed),
    EffectArray.map(({ write }) => write),
    EffectArray.dedupeWith((left, right) => left.normalized === right.normalized),
    EffectArray.take(MAX_ALIASES_PER_ENTITY),
  );

  return {
    aliases: kept,
    issues: EffectArray.map(dropped, ({ index, pronoun }) =>
      pronoun
        ? memoryValidationIssue({
            code: "alias_pronoun",
            path: [...path, "aliases", index],
            message: "An alias is never a pronoun on its own",
          })
        : memoryValidationIssue({
            code: "alias_not_in_text",
            path: [...path, "aliases", index],
            message: "An alias is another way the messages refer to this thing, copied from them",
          }),
    ),
  };
};
