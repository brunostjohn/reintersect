import type { GithubAuthoredItem } from "@reintersect/effect/services/githubCommentAuthors";
import type { Redacted } from "effect";
import type { PullRequestAuthors } from "./githubMachineMemoriesCache";
import type { ReviewBody } from "./githubMachineMemoriesImports";
import type {
  CandidateMemory,
  GithubSourceRow,
  GithubSourceVerdict,
} from "./githubMachineMemoriesVerdicts";
import {
  listGithubIssueCommentAuthors,
  listGithubReviewAuthors,
  listGithubReviewCommentAuthors,
} from "@reintersect/effect/services/githubCommentAuthors";
import { Array, Clock, Effect, Option, Record } from "effect";
import {
  DELETED_VERDICT,
  GITHUB_BOT_TYPE,
  HUMAN_VERDICT,
  UNKNOWN_VERDICT,
} from "./githubMachineMemoriesVerdicts";

const GITHUB_LISTING_MAX_PAGES = 10;

export interface GithubAccess {
  readonly installationToken: Redacted.Redacted<string>;
  readonly reserve: number;
}

export interface PullRequestListings {
  readonly authors: PullRequestAuthors;
  readonly names: Readonly<Record<string, string>>;
  readonly reviews: ReadonlyArray<ReviewBody>;
}

const machineName = ({ user, performed_via_github_app }: GithubAuthoredItem) =>
  Option.orElse(
    Option.flatMap(Option.fromNullable(performed_via_github_app), ({ slug, name }) =>
      Option.fromNullable(slug ?? name),
    ),
    () => Option.map(Option.fromNullable(user), ({ login }) => login),
  );

interface AuthorKindsOptions {
  readonly listed: {
    readonly items: ReadonlyArray<GithubAuthoredItem>;
    readonly complete: boolean;
  };
  readonly appsCount: boolean;
}

const authorKinds = ({ listed, appsCount }: AuthorKindsOptions) => {
  const machine = (item: GithubAuthoredItem) =>
    item.user?.type === GITHUB_BOT_TYPE || (appsCount && Boolean(item.performed_via_github_app));

  return {
    kinds: {
      complete: listed.complete,
      authors: Record.fromEntries(
        Array.map(
          listed.items,
          (item) => [String(item.id), machine(item) ? "machine" : "human"] as const,
        ),
      ),
    },
    names: Record.fromEntries(
      Array.filterMap(listed.items, (item) =>
        machine(item)
          ? Option.map(machineName(item), (name) => [String(item.id), name] as const)
          : Option.none(),
      ),
    ),
    bodies: Array.map(listed.items, (item) => ({
      machine: machine(item),
      name: Option.getOrNull(machineName(item)),
      body: item.body ?? "",
    })),
  };
};

interface ListPullRequestOptions {
  readonly access: GithubAccess;
  readonly source: GithubSourceRow;
}

export const listPullRequest = Effect.fn("backfills.githubMachineMemories.listPullRequest")(
  function* ({ access, source }: ListPullRequestOptions) {
    const listedAt = yield* Clock.currentTimeMillis;
    const options = {
      installationToken: access.installationToken,
      fullName: source.fullName,
      number: source.number,
      maxPages: GITHUB_LISTING_MAX_PAGES,
      reserve: access.reserve,
    };
    const issueComments = authorKinds({
      listed: yield* listGithubIssueCommentAuthors(options),
      appsCount: true,
    });
    const reviewComments = authorKinds({
      listed: yield* listGithubReviewCommentAuthors(options),
      appsCount: true,
    });
    const reviews = authorKinds({
      listed: yield* listGithubReviewAuthors(options),
      appsCount: false,
    });

    return {
      authors: {
        listedAt,
        issueComments: issueComments.kinds,
        reviewComments: reviewComments.kinds,
        reviews: reviews.kinds,
        importVerdicts: {},
      },
      names: { ...issueComments.names, ...reviewComments.names, ...reviews.names },
      reviews: reviews.bodies,
    } satisfies PullRequestListings;
  },
);

const searchedListings = (authors: PullRequestAuthors, source: GithubSourceRow) =>
  source.kind === "review" ? [authors.reviews] : [authors.issueComments, authors.reviewComments];

const listedIn = (authors: PullRequestAuthors, source: GithubSourceRow) =>
  Array.some(searchedListings(authors, source), (listing) =>
    Record.has(listing.authors, source.id),
  );

interface StaleOptions {
  readonly authors: PullRequestAuthors;
  readonly memories: ReadonlyArray<CandidateMemory>;
  readonly pullRequestKey: string;
}

interface CoveredOptions {
  readonly authors: PullRequestAuthors;
  readonly memory: CandidateMemory;
  readonly source: GithubSourceRow;
}

const covered = ({ authors, memory, source }: CoveredOptions) => {
  if (source.kind === "description") return true;
  if (source.kind === "import")
    return (
      authors.pullRequestAuthor !== undefined && Record.has(authors.importVerdicts, source.memoryId)
    );

  return memory.createdAt.getTime() < authors.listedAt || listedIn(authors, source);
};

export const cacheCovers = ({ authors, memories, pullRequestKey }: StaleOptions) =>
  Array.every(memories, (memory) =>
    Array.every(
      memory.sources,
      (source) => source.pullRequestKey !== pullRequestKey || covered({ authors, memory, source }),
    ),
  );

export const verdictFrom = (
  listings: Option.Option<PullRequestListings>,
  source: GithubSourceRow,
) =>
  Option.match(listings, {
    onNone: () => UNKNOWN_VERDICT,
    onSome: ({ authors, names }) => {
      const searched = searchedListings(authors, source);
      const kind = Array.findFirst(searched, (listing) => Record.get(listing.authors, source.id));

      if (Option.isSome(kind) && kind.value === "machine") {
        return {
          verdict: "machine",
          name: Option.getOrNull(Record.get(names, source.id)),
        } satisfies GithubSourceVerdict;
      }
      if (Option.isSome(kind)) return HUMAN_VERDICT;

      return Array.every(searched, ({ complete }) => complete) ? DELETED_VERDICT : UNKNOWN_VERDICT;
    },
  });
