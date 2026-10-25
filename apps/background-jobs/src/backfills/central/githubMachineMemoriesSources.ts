import type { GithubPullRequestText } from "@reintersect/effect/services/githubCommentAuthors";
import type { ListedPullRequest } from "./githubMachineMemoriesImports";
import type { GithubAccess, PullRequestListings } from "./githubMachineMemoriesListings";
import type { CandidateMemory, GithubSourceRow } from "./githubMachineMemoriesVerdicts";
import { HttpClient } from "@effect/platform";
import {
  GithubBudgetReservedError,
  getGithubPullRequestText,
  getGithubRateLimit,
} from "@reintersect/effect/services/githubCommentAuthors";
import { Array, Effect, HashMap, Option, Record, Redacted, Ref, Schema } from "effect";
import { GithubCoding } from "#services/githubCoding";
import { readPullRequestAuthors, writePullRequestAuthors } from "./githubMachineMemoriesCache";
import { cacheUpdate, descriptionVerdict, storedAuthor } from "./githubMachineMemoriesDescriptions";
import { pullRequestImportVerdicts } from "./githubMachineMemoriesImports";
import { cacheCovers, listPullRequest, verdictFrom } from "./githubMachineMemoriesListings";
import { awaitsDescription, UNKNOWN_VERDICT } from "./githubMachineMemoriesVerdicts";

const GITHUB_BUDGET_FLOOR = 1000;

const GITHUB_BUDGET_FLOOR_SHARE = 0.2;

const LISTED_KINDS: ReadonlyArray<GithubSourceRow["kind"]> = ["comment", "review", "import"];

export class GithubCredentialUnavailableError extends Schema.TaggedError<GithubCredentialUnavailableError>()(
  "GithubCredentialUnavailableError",
  {},
) {}

const githubAccess = Effect.fn("backfills.githubMachineMemories.access")(function* (
  organizationId: string,
) {
  const githubCoding = yield* GithubCoding;

  const credential = yield* githubCoding.sandboxCredential({
    orgId: organizationId,
    repositoryIds: [],
  });

  if (Option.isNone(credential)) return yield* new GithubCredentialUnavailableError();

  const installationToken = Redacted.make(credential.value.accessToken);
  const { limit, remaining } = yield* getGithubRateLimit({ installationToken });
  const reserve = Math.max(GITHUB_BUDGET_FLOOR, Math.ceil(limit * GITHUB_BUDGET_FLOOR_SHARE));

  yield* Effect.annotateCurrentSpan({ "github.remaining": remaining, "github.reserve": reserve });

  if (remaining < reserve) return yield* new GithubBudgetReservedError({ remaining });

  return { installationToken, reserve } satisfies GithubAccess;
});

interface ReadGithubEvidenceOptions {
  readonly organizationId: string;
  readonly memories: ReadonlyArray<CandidateMemory>;
}

export const readGithubEvidence = Effect.fn("backfills.githubMachineMemories.readEvidence")(
  function* ({ organizationId, memories }: ReadGithubEvidenceOptions) {
    const client = yield* HttpClient.HttpClient;

    const requests = yield* Ref.make(0);
    const counted = HttpClient.tapRequest(client, () => Ref.update(requests, (sent) => sent + 1));
    const access = yield* Effect.cached(
      githubAccess(organizationId).pipe(Effect.provideService(HttpClient.HttpClient, client)),
    );
    const rows = Array.flatMap(memories, (memory) => memory.sources);
    const pullRequestRows = Array.dedupeWith(
      rows,
      (left, right) => left.pullRequestKey === right.pullRequestKey,
    );
    const rowsOn = (pullRequestKey: string, kinds: ReadonlyArray<GithubSourceRow["kind"]>) =>
      Array.some(
        rows,
        (row) => row.pullRequestKey === pullRequestKey && Array.contains(kinds, row.kind),
      );
    const readText = (source: GithubSourceRow) =>
      Effect.flatMap(access, (granted) =>
        getGithubPullRequestText({
          installationToken: granted.installationToken,
          fullName: source.fullName,
          number: source.number,
        }),
      ).pipe(
        Effect.asSome,
        Effect.catchTag("IntegrationAdapterError", (error) =>
          Effect.logWarning("Could not read a GitHub pull request", {
            cause: error.cause._tag,
          }).pipe(Effect.as(Option.none<GithubPullRequestText>())),
        ),
        Effect.map((text) => [source.pullRequestKey, text] as const),
        Effect.provideService(HttpClient.HttpClient, counted),
      );
    const listed = yield* Effect.forEach(pullRequestRows, (source) =>
      Effect.gen(function* () {
        const stored = yield* readPullRequestAuthors({
          organizationId,
          externalRef: source.externalRef,
        });

        if (!rowsOn(source.pullRequestKey, LISTED_KINDS)) {
          return {
            source,
            origin: "unlisted",
            listings: Option.none(),
            stored,
          } satisfies ListedPullRequest;
        }

        const usable = Option.filter(stored, (authors) =>
          cacheCovers({ authors, memories, pullRequestKey: source.pullRequestKey }),
        );

        if (Option.isSome(usable)) {
          return {
            source,
            origin: "cache",
            listings: Option.some<PullRequestListings>({
              authors: usable.value,
              names: {},
              reviews: [],
            }),
            stored,
          } satisfies ListedPullRequest;
        }

        const fresh = yield* listPullRequest({ access: yield* access, source }).pipe(
          Effect.asSome,
          Effect.catchTag("IntegrationAdapterError", (error) =>
            Effect.logWarning("Could not list a GitHub pull request's authors", {
              cause: error.cause._tag,
            }).pipe(Effect.as(Option.none<PullRequestListings>())),
          ),
        );

        return { source, origin: "github", listings: fresh, stored } satisfies ListedPullRequest;
      }),
    ).pipe(Effect.provideService(HttpClient.HttpClient, counted));
    const textReads = Array.filter(
      listed,
      (entry) =>
        (entry.origin === "github" &&
          Option.isSome(entry.listings) &&
          rowsOn(entry.source.pullRequestKey, ["import"])) ||
        (rowsOn(entry.source.pullRequestKey, ["description"]) &&
          Option.isNone(storedAuthor(entry.stored))),
    );
    const texts = HashMap.fromIterable(
      yield* Effect.forEach(textReads, (entry) => readText(entry.source)),
    );
    const judged = Array.map(listed, (entry) => ({
      entry,
      imports: pullRequestImportVerdicts({ entry, memories, texts }),
      description: descriptionVerdict({ entry, texts }),
    }));

    yield* Effect.forEach(
      judged,
      (pullRequest) =>
        Option.match(
          cacheUpdate({ entry: pullRequest.entry, imports: pullRequest.imports, texts }),
          {
            onNone: () => Effect.void,
            onSome: (authors) =>
              writePullRequestAuthors({
                organizationId,
                externalRef: pullRequest.entry.source.externalRef,
                authors,
              }),
          },
        ),
      { discard: true },
    );

    const byPullRequest = HashMap.fromIterable(
      Array.map(
        judged,
        (pullRequest) => [pullRequest.entry.source.pullRequestKey, pullRequest] as const,
      ),
    );
    const rowVerdict = (source: GithubSourceRow) => {
      const pullRequest = HashMap.get(byPullRequest, source.pullRequestKey);

      if (source.kind === "description") {
        return Option.getOrElse(
          Option.map(pullRequest, (found) => found.description),
          () => UNKNOWN_VERDICT,
        );
      }
      if (source.kind !== "import") {
        return verdictFrom(
          Option.flatMap(pullRequest, (found) => found.entry.listings),
          source,
        );
      }

      return Option.getOrElse(
        Option.flatMap(pullRequest, (found) => Record.get(found.imports, source.memoryId)),
        () => UNKNOWN_VERDICT,
      );
    };
    const verdicts = Record.fromEntries(
      Array.map(rows, (source) => [source.key, rowVerdict(source)] as const),
    );
    const awaitingDescription = Array.filter(memories, (memory) =>
      awaitsDescription({ memory, verdicts }),
    );
    const quotedRows = Array.flatMap(awaitingDescription, (memory) =>
      Array.filter(memory.sources, (source) => source.quote !== null),
    );
    const quotedPullRequests = Array.dedupeWith(
      quotedRows,
      (left, right) => left.pullRequestKey === right.pullRequestKey,
    );
    const describedRows = Array.filter(
      quotedPullRequests,
      (source) => !HashMap.has(texts, source.pullRequestKey),
    );
    const describedTexts = yield* Effect.forEach(describedRows, readText);

    return {
      verdicts,
      pullRequests: HashMap.union(texts, HashMap.fromIterable(describedTexts)),
      requests: yield* Ref.get(requests),
      pullRequestsCached: Array.filter(listed, (entry) => entry.origin === "cache").length,
      pullRequestsListed: Array.filter(listed, (entry) => entry.origin === "github").length,
      pullRequestsFetched: textReads.length + describedRows.length,
    };
  },
);
