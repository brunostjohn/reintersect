import type { OutcomeRecorded } from "./outcomeToolkit";
import { Array, Option } from "effect";

export const citationMissingMessage = (toolName: string) =>
  `Nothing was posted. Link at least one of the sources you were given, as a markdown link on the words it supports, and call ${toolName} again.`;

export const CITATION_QUIET_MESSAGE =
  "Nothing was posted, and this turn ends quietly because the message still links none of the sources you were given. Call no more tools.";

export const citesSource = (text: string, citations: Option.Option<ReadonlyArray<string>>) =>
  Option.match(citations, {
    onNone: () => true,
    onSome: (sources) => Array.some(sources, (source) => text.includes(source)),
  });

export type CitationVerdict = "cited" | "retry" | "quiet";

interface CitationVerdictOptions {
  readonly text: string;
  readonly citations: Option.Option<ReadonlyArray<string>>;
  readonly missedBefore: boolean;
}

export const citationVerdict = ({
  text,
  citations,
  missedBefore,
}: CitationVerdictOptions): CitationVerdict => {
  if (citesSource(text, citations)) return "cited";

  return missedBefore ? "quiet" : "retry";
};

export const citationRefusal = (verdict: Exclude<CitationVerdict, "cited">, toolName: string) =>
  ({
    recorded: verdict === "quiet",
    message: verdict === "quiet" ? CITATION_QUIET_MESSAGE : citationMissingMessage(toolName),
  }) satisfies OutcomeRecorded;
