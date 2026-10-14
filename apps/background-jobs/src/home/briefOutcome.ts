import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";

export const BRIEF_OUTCOME_LINE_MAX = 240;

interface PullRequestFacts {
  readonly owner: string;
  readonly name: string;
  readonly pullRequestNumber: number | null;
  readonly pullRequestState: string | null;
}

interface DeclaredOutcome {
  readonly kind: "complete" | "failed";
  readonly sentence: string;
}

export interface BriefRunFacts {
  readonly hasError: boolean;
  readonly summaries: ReadonlyArray<{ readonly summary: string }>;
  readonly codingSandbox: { readonly repositories: ReadonlyArray<PullRequestFacts> } | null;
  readonly declared: DeclaredOutcome | null;
}

const pullRequestLine = ({ owner, name, pullRequestNumber, pullRequestState }: PullRequestFacts) =>
  Option.map(Option.fromNullable(pullRequestNumber), (number) => {
    const inputs = { number: String(number), repository: `${owner}/${name}` };

    return Match.value(pullRequestState?.toLowerCase()).pipe(
      Match.when("merged", () => m.agents_all_outcome_pr_merged(inputs)),
      Match.when("closed", () => m.agents_all_outcome_pr_closed(inputs)),
      Match.orElse(() => m.agents_all_outcome_pr_open(inputs)),
    );
  });

const tidied = (text: string) => text.replace(/\s+/g, " ").trim();

const closed = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

const capped = (text: string) =>
  text.length <= BRIEF_OUTCOME_LINE_MAX
    ? text
    : `${text.slice(0, BRIEF_OUTCOME_LINE_MAX - 1).trimEnd()}…`;

export const briefRunFailed = ({ hasError, declared }: BriefRunFacts) =>
  hasError || declared?.kind === "failed";

const listedSummary = ({ summaries }: BriefRunFacts) =>
  Option.map(Array.head(summaries), ({ summary }) => summary);

const declaredSentence = ({ declared }: BriefRunFacts, kind: DeclaredOutcome["kind"]) =>
  pipe(
    Option.fromNullable(declared),
    Option.filter((outcome) => outcome.kind === kind),
    Option.map(({ sentence }) => sentence),
  );

const outcomeCandidates = (facts: BriefRunFacts) =>
  briefRunFailed(facts)
    ? [listedSummary(facts), declaredSentence(facts, "failed")]
    : [
        Array.findFirst(facts.codingSandbox?.repositories ?? [], pullRequestLine),
        listedSummary(facts),
        declaredSentence(facts, "complete"),
      ];

export const briefRunOutcomeLine = (facts: BriefRunFacts) =>
  pipe(
    Array.getSomes(outcomeCandidates(facts)),
    Array.map(tidied),
    Array.findFirst((text) => text.length > 0),
    Option.map((text) => capped(closed(text))),
    Option.getOrNull,
  );
