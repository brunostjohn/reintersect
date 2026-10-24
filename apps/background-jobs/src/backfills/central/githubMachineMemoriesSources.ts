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
import { pullRequestImportVerdicts } from "./githubMachineMemoriesImports";
import { cacheCovers, listPullRequest, verdictFrom } from "./githubMachineMemoriesListings";
import { awaitsDescription, UNKNOWN_VERDICT } from "./githubMachineMemoriesVerdicts";

const GITHUB_BUDGET_FLOOR = 1000;

const GITHUB_BUDGET_FLOOR_SHARE = 0.2;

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
    const importsOn = (pullRequestKey: string) =>
      Array.some(rows, (row) => row.kind === "import" && row.pullRequestKey === pullRequestKey);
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
        const key = { organizationId, externalRef: source.externalRef };
        const stored = yield* readPullRequestAuthors(key);
        const usable = Option.filter(stored, (authors) =>
          cacheCovers({ authors, memories, pullRequestKey: source.pullRequestKey }),
        );

        if (Option.isSome(usable)) {
          return {
            source,
            cached: true,
            listings: Option.some<PullRequestListings>({
              authors: usable.value,
              names: {},
              reviews: [],
            }),
            previousImports: {},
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

        return {
          source,
          cached: false,
          listings: fresh,
          previousImports: Option.match(stored, {
            onNone: () => ({}),
            onSome: (authors) => authors.importVerdicts,
          }),
        } satisfies ListedPullRequest;
      }),
    ).pipe(Effect.provideService(HttpClient.HttpClient, counted));
    const textForImports = Array.filter(
      listed,
      (entry) =>
        !entry.cached && Option.isSome(entry.listings) && importsOn(entry.source.pullRequestKey),
    );
    const importTexts = HashMap.fromIterable(
      yield* Effect.forEach(textForImports, (entry) => readText(entry.source)),
    );
    const judged = Array.map(listed, (entry) => ({
      entry,
      imports: pullRequestImportVerdicts({ entry, memories, texts: importTexts }),
    }));

    yield* Effect.forEach(
      Array.filter(judged, (pullRequest) => !pullRequest.entry.cached),
      (pullRequest) =>
        Option.match(pullRequest.entry.listings, {
          onNone: () => Effect.void,
          onSome: (listings) =>
            writePullRequestAuthors({
              organizationId,
              externalRef: pullRequest.entry.source.externalRef,
              authors: {
                ...listings.authors,
                importVerdicts: {
                  ...pullRequest.entry.previousImports,
                  ...(Option.isSome(
                    Option.flatten(
                      HashMap.get(importTexts, pullRequest.entry.source.pullRequestKey),
                    ),
                  )
                    ? Record.map(pullRequest.imports, (verdict) => verdict.verdict)
                    : {}),
                },
              },
            }),
        }),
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
      (source) => !HashMap.has(importTexts, source.pullRequestKey),
    );
    const describedTexts = yield* Effect.forEach(describedRows, readText);

    return {
      verdicts,
      pullRequests: HashMap.union(importTexts, HashMap.fromIterable(describedTexts)),
      requests: yield* Ref.get(requests),
      pullRequestsCached: Array.filter(listed, (entry) => entry.cached).length,
      pullRequestsListed: Array.filter(listed, (entry) => !entry.cached).length,
      pullRequestsFetched: textForImports.length + describedRows.length,
    };
  },
);
