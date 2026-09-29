import type { DecisionExtractionWire } from "#schemas";
import type { DecisionValidationIssue } from "#shared/types";
import type { PreparedDecisionExtraction, SourceReference } from "./types";
import { quoteRange } from "@reintersect/tiptap/isomorphic";
import { Array, HashSet, Option } from "effect";
import { truncateText } from "#conversation/resourceBudget";
import { formatDecisionValidationPath } from "#shared/validation";
import { resolveSources } from "./fieldValidation";
import { resolveWireReferenceHandles } from "./referenceHandles";

const QUOTE_REPAIR_SOURCE_MAX_LENGTH = 2000;
const QUOTE_REPAIR_CONTEXT_LENGTH = 800;
const QUOTE_REPAIR_ANCHOR_WORDS = [3, 2] as const;

const quoteAnchor = (text: string, quote: string) => {
  const words = quote.trim().split(/\s+/u);
  const runs = Array.flatMap(QUOTE_REPAIR_ANCHOR_WORDS, (size) =>
    Array.map(Array.range(0, Math.max(0, words.length - size)), (start) =>
      words.slice(start, start + size).join(" "),
    ),
  );

  return Array.findFirst(runs, (run) => Option.fromNullable(quoteRange(text, run)));
};

const repairSourceText = (text: string, quote: string) => {
  if (text.length <= QUOTE_REPAIR_SOURCE_MAX_LENGTH) return text;

  const anchor = Option.match(quoteAnchor(text, quote), {
    onNone: () => 0,
    onSome: (range) => range.from,
  });
  const from = Math.max(0, anchor - QUOTE_REPAIR_CONTEXT_LENGTH);
  const to = Math.min(text.length, anchor + quote.length + QUOTE_REPAIR_CONTEXT_LENGTH);
  const start = /[\uDC00-\uDFFF]/.test(text.charAt(from)) ? from + 1 : from;
  const window = truncateText(text.slice(start), to - start);

  return `${start > 0 ? "…" : ""}${window}${to < text.length ? "…" : ""}`;
};

interface QuoteRepairContextOptions {
  readonly prepared: PreparedDecisionExtraction;
  readonly invalidExtraction: DecisionExtractionWire;
  readonly validationIssues: readonly DecisionValidationIssue[];
}

export const createQuoteRepairContext = ({
  prepared,
  invalidExtraction,
  validationIssues,
}: QuoteRepairContextOptions) => {
  if (invalidExtraction.outcome === "insufficient") return [];

  const quotePaths = HashSet.fromIterable(
    Array.filterMap(validationIssues, (issue) =>
      issue.code === "quote_mismatch"
        ? Option.some(formatDecisionValidationPath(issue.path))
        : Option.none(),
    ),
  );

  if (HashSet.size(quotePaths) === 0) return [];

  const { wire } = resolveWireReferenceHandles(prepared.handles, invalidExtraction);
  const groups = [
    {
      path: ["decision", "sources"],
      statement: wire.decision.statement,
      sources: wire.decision.sources,
    },
    ...Array.flatMap(
      ["goals", "evidence", "options", "reviewTriggers", "unresolvedQuestions"] as const,
      (collection) =>
        Array.map(wire[collection], (node, index) => ({
          path: [collection, index, "sources"],
          statement: node.statement,
          sources: node.sources,
        })),
    ),
    ...Array.map(wire.entities, (node, index) => ({
      path: ["entities", index, "sources"],
      statement: node.name,
      sources: node.sources,
    })),
    ...Array.map(wire.actionItems, (node, index) => ({
      path: ["actionItems", index, "ownershipSources"],
      statement: node.statement,
      sources: node.ownershipSources,
    })),
    ...Array.map(wire.goals, (node, index) => ({
      path: ["goals", index, "successCriteriaSources"],
      statement: node.successCriteria ?? node.statement,
      sources: node.successCriteriaSources ?? [],
    })),
    ...Array.filterMap(wire.options, (node, index) =>
      node.disposition === "chosen"
        ? Option.none()
        : Option.some({
            path: ["options", index, "dispositionSources"],
            statement: node.dispositionReason ?? node.statement,
            sources: node.dispositionSources,
          }),
    ),
  ];

  const quotes = Array.flatMap(groups, (group) =>
    Array.filterMap(
      resolveSources<SourceReference>({
        index: prepared.index,
        path: group.path,
        sources: group.sources,
      }).value,
      (resolved) => {
        const path = formatDecisionValidationPath([...group.path, resolved.sourceIndex, "quote"]);

        if (!HashSet.has(quotePaths, path) || resolved.source.quote === null) return Option.none();

        return Option.some({
          path,
          statement: group.statement,
          quote: resolved.source.quote,
          sourceText: repairSourceText(
            resolved.kind === "message" ? resolved.message.text : resolved.part.text,
            resolved.source.quote,
          ),
        });
      },
    ),
  );

  return Array.map(
    Object.values(Array.groupBy(quotes, (quote) => `text:${quote.sourceText}`)),
    (group) => ({
      sourceText: group[0].sourceText,
      quotes: Array.map(group, ({ sourceText, ...quote }) => quote),
    }),
  );
};
