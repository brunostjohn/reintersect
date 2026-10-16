import type { BlockUiPath } from "./types.ts";
import { Array, Equivalence, Option, ParseResult, Predicate, Schema } from "effect";

export const BlockUiInvalidReasonSchema = Schema.Literal(
  "malformed",
  "unknownNode",
  "unknownMark",
  "invalidAttrs",
  "invalidContent",
  "limitExceeded",
);

export const BlockUiRuleSchema = Schema.Literal(
  "BlockUiAnatomy",
  "BlockUiContentModel",
  "BlockUiSectionDepth",
  "BlockUiTabsNesting",
  "BlockUiFormNesting",
  "BlockUiFormZone",
  "BlockUiSubmitPlacement",
  "BlockUiFormOnlyField",
  "BlockUiWideInColumn",
  "BlockUiStackNesting",
  "BlockUiCollapsedSectionReachable",
  "BlockUiToggleTarget",
  "BlockUiUniqueLabel",
  "BlockUiVisibleText",
  "BlockUiTextLength",
  "BlockUiProseDepth",
  "BlockUiMarkCombination",
  "BlockUiLinkedHeaderTitle",
  "BlockUiLinkedItemTitle",
  "BlockUiLinkedRowTitle",
  "BlockUiDuplicateKey",
  "BlockUiSharedInputChange",
  "BlockUiAudienceNesting",
  "BlockUiChoiceResults",
  "BlockUiLimit",
);

export const BlockUiIssueSchema = Schema.Struct({
  reason: BlockUiInvalidReasonSchema,
  rule: Schema.optional(BlockUiRuleSchema),
  path: Schema.Array(Schema.Union(Schema.String, Schema.Number)),
  message: Schema.String,
});

export type BlockUiInvalidReason = typeof BlockUiInvalidReasonSchema.Type;
export type BlockUiRule = typeof BlockUiRuleSchema.Type;
export type BlockUiIssue = typeof BlockUiIssueSchema.Type;

export class BlockUiInvalid extends Schema.TaggedError<BlockUiInvalid>()("BlockUiInvalid", {
  ...BlockUiIssueSchema.fields,
  issues: Schema.NonEmptyArray(BlockUiIssueSchema),
}) {}

export const blockUiInvalid = (issues: Array.NonEmptyReadonlyArray<BlockUiIssue>) =>
  new BlockUiInvalid({ ...Array.headNonEmpty(issues), issues });

interface ParseIssuesOptions {
  readonly reason: BlockUiInvalidReason;
  readonly path: BlockUiPath;
  readonly error: ParseResult.ParseError;
}

const EXPECTED_ACTUAL = /^Expected (.+), actual (.+)$/su;
const MAX_LISTED_ALTERNATIVES = 6;

const samePath = Array.getEquivalence(Equivalence.strict<PropertyKey>());

const mergedMessage = (messages: Array.NonEmptyReadonlyArray<string>) =>
  Option.match(
    Option.all(
      Array.map(messages, (message) => Option.fromNullable(EXPECTED_ACTUAL.exec(message))),
    ),
    {
      onNone: () => Array.join(messages, "; "),
      onSome: (matches) => {
        const expected = Array.filter(
          Array.map(matches, ([, alternative]) => alternative),
          (alternative) => alternative !== "undefined",
        );
        const listed =
          expected.length > MAX_LISTED_ALTERNATIVES
            ? `one of ${expected.length} allowed values`
            : Array.join(expected, " or ");

        return `Expected ${listed}, actual ${Array.headNonEmpty(matches)[2]}`;
      },
    },
  );

const groupedByPath = (issues: ReadonlyArray<ParseResult.ArrayFormatterIssue>) =>
  Array.match(issues, {
    onEmpty: () => [],
    onNonEmpty: (nonEmpty) =>
      Array.groupWith(nonEmpty, (left, right) => samePath(left.path, right.path)),
  });

export const parseIssues = ({ reason, path, error }: ParseIssuesOptions) =>
  Array.map(groupedByPath(ParseResult.ArrayFormatter.formatErrorSync(error)), (group) => ({
    reason,
    path: [
      ...path,
      ...Array.map(Array.headNonEmpty(group).path, (key) =>
        Predicate.isSymbol(key) ? key.toString() : key,
      ),
    ],
    message: mergedMessage(Array.map(group, ({ message }) => message)),
  }));
