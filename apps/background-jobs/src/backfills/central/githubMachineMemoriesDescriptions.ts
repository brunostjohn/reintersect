import type { PullRequestAuthor, PullRequestAuthors } from "./githubMachineMemoriesCache";
import type { ListedPullRequest, PullRequestTexts } from "./githubMachineMemoriesImports";
import type { ImportVerdict } from "./githubMachineMemoriesVerdicts";
import { HashMap, Option, Record } from "effect";
import { pullRequestAuthorVerdict, UNKNOWN_VERDICT } from "./githubMachineMemoriesVerdicts";

const NOTHING_LISTED = { authors: {}, complete: false };

const UNLISTED_AUTHORS = {
  listedAt: 0,
  issueComments: NOTHING_LISTED,
  reviewComments: NOTHING_LISTED,
  reviews: NOTHING_LISTED,
  importVerdicts: {},
} satisfies PullRequestAuthors;

export const storedAuthor = (stored: Option.Option<PullRequestAuthors>) =>
  Option.flatMap(stored, (authors) => Option.fromNullable(authors.pullRequestAuthor));

interface PullRequestReadOptions {
  readonly entry: ListedPullRequest;
  readonly texts: PullRequestTexts;
}

export const descriptionVerdict = ({ entry, texts }: PullRequestReadOptions) =>
  Option.match(HashMap.get(texts, entry.source.pullRequestKey), {
    onNone: () => Option.getOrElse(storedAuthor(entry.stored), () => UNKNOWN_VERDICT),
    onSome: (read) =>
      Option.match(read, { onNone: () => UNKNOWN_VERDICT, onSome: pullRequestAuthorVerdict }),
  });

const carriedImportVerdicts = (
  stored: Option.Option<PullRequestAuthors>,
  author: Option.Option<PullRequestAuthor>,
) =>
  Option.match(
    Option.filter(
      stored,
      (authors) =>
        authors.pullRequestAuthor !== undefined ||
        Option.exists(author, (judged) => judged.verdict === "human"),
    ),
    { onNone: () => ({}), onSome: (authors) => authors.importVerdicts },
  );

interface CacheUpdateOptions extends PullRequestReadOptions {
  readonly imports: Readonly<Record<string, ImportVerdict>>;
}

export const cacheUpdate = ({ entry, imports, texts }: CacheUpdateOptions) => {
  const read = Option.flatten(HashMap.get(texts, entry.source.pullRequestKey));
  const known = storedAuthor(entry.stored);

  if (entry.origin === "github") {
    const author = Option.orElse(Option.map(read, pullRequestAuthorVerdict), () => known);

    return Option.map(entry.listings, (listings) => ({
      ...listings.authors,
      importVerdicts: {
        ...carriedImportVerdicts(entry.stored, author),
        ...(Option.isSome(read) ? Record.map(imports, (verdict) => verdict.verdict) : {}),
      },
      pullRequestAuthor: Option.getOrUndefined(author),
    }));
  }
  if (Option.isSome(known)) return Option.none<PullRequestAuthors>();

  return Option.map(read, (text) => {
    const author = pullRequestAuthorVerdict(text);

    return {
      ...Option.getOrElse(entry.stored, () => UNLISTED_AUTHORS),
      importVerdicts: carriedImportVerdicts(entry.stored, Option.some(author)),
      pullRequestAuthor: author,
    };
  });
};
