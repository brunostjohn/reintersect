import type { GithubPullRequestText } from "@reintersect/effect/services/githubCommentAuthors";
import type { PullRequestAuthors } from "./githubMachineMemoriesCache";
import type { PullRequestListings } from "./githubMachineMemoriesListings";
import type {
  CandidateMemory,
  GithubSourceRow,
  GithubSourceVerdict,
  ImportVerdict,
  ImportVerdictKind,
} from "./githubMachineMemoriesVerdicts";
import { groundQuote } from "@reintersect/agent-memory/extraction";
import { Array, HashMap, Option, Record } from "effect";
import {
  HUMAN_VERDICT,
  pullRequestAuthorVerdict,
  UNKNOWN_VERDICT,
} from "./githubMachineMemoriesVerdicts";

const IMPORT_ROLLUP_ORDER: ReadonlyArray<ImportVerdictKind> = ["human", "unknown", "machine"];

export interface ReviewBody {
  readonly machine: boolean;
  readonly name: string | null;
  readonly body: string;
}

interface ImportRowVerdictOptions {
  readonly quote: string | null;
  readonly reviews: ReadonlyArray<ReviewBody>;
  readonly description: Option.Option<GithubPullRequestText>;
}

export const importRowVerdict = ({ quote, reviews, description }: ImportRowVerdictOptions) => {
  if (quote === null || Option.isNone(description)) return UNKNOWN_VERDICT;

  const groundedIn = (messageText: string) => groundQuote({ quote, messageText });
  const author = pullRequestAuthorVerdict(description.value);
  const described = groundedIn(description.value.title) || groundedIn(description.value.body ?? "");

  if (
    (described && author.verdict === "human") ||
    Array.some(reviews, (review) => !review.machine && groundedIn(review.body))
  )
    return HUMAN_VERDICT;
  if (described) return author;

  return Option.match(
    Array.findFirst(reviews, (review) => review.machine && groundedIn(review.body)),
    {
      onNone: () => UNKNOWN_VERDICT,
      onSome: (review) => ({ verdict: "machine", name: review.name }) satisfies GithubSourceVerdict,
    },
  );
};

export const rollUpImportVerdicts = <V extends GithubSourceVerdict>(verdicts: ReadonlyArray<V>) =>
  Option.getOrElse(
    Array.findFirst(IMPORT_ROLLUP_ORDER, (kind) =>
      Array.findFirst(verdicts, (judged) => judged.verdict === kind),
    ),
    () => UNKNOWN_VERDICT,
  );

type ListingOrigin = "cache" | "github" | "unlisted";

export interface ListedPullRequest {
  readonly source: GithubSourceRow;
  readonly origin: ListingOrigin;
  readonly listings: Option.Option<PullRequestListings>;
  readonly stored: Option.Option<PullRequestAuthors>;
}

export type PullRequestTexts = HashMap.HashMap<string, Option.Option<GithubPullRequestText>>;

const storedImportVerdict = (kind: ImportVerdictKind) =>
  kind === "machine"
    ? ({ verdict: kind, name: null } satisfies ImportVerdict)
    : ({ verdict: kind } satisfies ImportVerdict);

interface MemoryImportVerdictOptions {
  readonly entry: ListedPullRequest;
  readonly memory: CandidateMemory;
  readonly rows: ReadonlyArray<GithubSourceRow>;
  readonly texts: PullRequestTexts;
}

const memoryImportVerdict = ({ entry, memory, rows, texts }: MemoryImportVerdictOptions) =>
  Option.match(entry.listings, {
    onNone: () => UNKNOWN_VERDICT,
    onSome: (listings) => {
      if (entry.origin === "cache") {
        return Option.getOrElse(
          Option.map(Record.get(listings.authors.importVerdicts, memory.id), storedImportVerdict),
          () => UNKNOWN_VERDICT,
        );
      }

      return rollUpImportVerdicts(
        Array.map(rows, (row) =>
          importRowVerdict({
            quote: row.quote,
            reviews: listings.reviews,
            description: Option.flatten(HashMap.get(texts, entry.source.pullRequestKey)),
          }),
        ),
      );
    },
  });

interface PullRequestImportVerdictsOptions {
  readonly entry: ListedPullRequest;
  readonly memories: ReadonlyArray<CandidateMemory>;
  readonly texts: PullRequestTexts;
}

export const pullRequestImportVerdicts = ({
  entry,
  memories,
  texts,
}: PullRequestImportVerdictsOptions) =>
  Record.fromEntries(
    Array.filterMap(memories, (memory) => {
      const rows = Array.filter(
        memory.sources,
        (source) =>
          source.kind === "import" && source.pullRequestKey === entry.source.pullRequestKey,
      );

      return Array.isNonEmptyReadonlyArray(rows)
        ? Option.some([memory.id, memoryImportVerdict({ entry, memory, rows, texts })] as const)
        : Option.none();
    }),
  );
