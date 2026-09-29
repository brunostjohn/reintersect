import type { GithubReferenceTarget } from "#schema/externalReferences/github";
import type { SourceMaterial, SourceMaterialPart } from "#services/decisionSourceMaterial/types";
import { type HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Option, Order, Schema } from "effect";
import {
  SourceMaterialUnsupported,
  sourceMaterialBody,
  sourceMaterialText,
} from "#services/decisionSourceMaterial/types";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { readGithubReferenceResponse } from "./http";

const GITHUB_MATERIAL_PAGE_SIZE = 100;

export const GITHUB_MATERIAL_PAGE_LIMIT = 2;

const NullableText = Schema.NullOr(Schema.String);

const GithubActorSchema = Schema.NullOr(
  Schema.Struct({ login: Schema.String, type: Schema.optional(NullableText) }),
);

const GithubActor = Schema.optional(GithubActorSchema);

const isBot = (actor: typeof GithubActorSchema.Type | undefined) => actor?.type === "Bot";

const GithubMaterialIssue = Schema.Struct({
  body: Schema.optional(NullableText),
  html_url: Schema.String,
  created_at: Schema.String,
  user: GithubActor,
});

const GithubMaterialComment = Schema.Struct({
  id: Schema.Number,
  body: Schema.optional(NullableText),
  html_url: Schema.String,
  created_at: Schema.String,
  user: GithubActor,
});

const GithubMaterialReview = Schema.Struct({
  id: Schema.Number,
  body: Schema.optional(NullableText),
  html_url: Schema.String,
  submitted_at: Schema.optional(NullableText),
  user: GithubActor,
});

type GithubMaterialComment = typeof GithubMaterialComment.Type;
type GithubMaterialReview = typeof GithubMaterialReview.Type;
type GithubMaterialTarget = Extract<GithubReferenceTarget, { kind: "issue" | "pull_request" }>;

const isMaterialTarget = (target: GithubReferenceTarget): target is GithubMaterialTarget =>
  target.kind === "issue" || target.kind === "pull_request";

const lastPageOf = (response: HttpClientResponse.HttpClientResponse) =>
  Option.fromNullable(
    /<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/.exec(response.headers.link ?? "")?.[1],
  ).pipe(Option.map(Number));

interface PagedRead<A> {
  readonly items: readonly A[];
  readonly truncated: boolean;
}

const readPaged = <A, I>(
  client: HttpClient.HttpClient,
  path: string,
  schema: Schema.Schema<A, I>,
) => {
  const readPage = (page: number) =>
    client
      .execute(
        HttpClientRequest.get(`${GITHUB_API_BASE}${path}`).pipe(
          HttpClientRequest.setUrlParams({ per_page: GITHUB_MATERIAL_PAGE_SIZE, page }),
        ),
      )
      .pipe(
        Effect.flatMap(readGithubReferenceResponse),
        Effect.flatMap((response) =>
          HttpClientResponse.schemaBodyJson(Schema.Array(schema))(response).pipe(
            Effect.map((items) => ({
              items,
              lastPage: Option.getOrElse(lastPageOf(response), () => page),
            })),
          ),
        ),
      );

  return Effect.gen(function* () {
    const first = yield* readPage(1);
    const newestPages =
      first.lastPage <= 1
        ? []
        : Array.range(Math.max(2, first.lastPage - GITHUB_MATERIAL_PAGE_LIMIT + 2), first.lastPage);
    const newest = yield* Effect.forEach(newestPages, readPage);

    return {
      items: [...first.items, ...Array.flatMap(newest, (page) => page.items)],
      truncated: first.lastPage > GITHUB_MATERIAL_PAGE_LIMIT,
    } satisfies PagedRead<A>;
  });
};

const commentPart =
  (prefix: string) =>
  (comment: GithubMaterialComment): Option.Option<SourceMaterialPart> =>
    Option.map(Option.fromNullable(sourceMaterialBody(comment.body)), (text) => ({
      partId: `${prefix}:${comment.id}`,
      kind: "comment",
      author: comment.user?.login ?? null,
      bot: isBot(comment.user),
      url: comment.html_url,
      text,
      createdAt: comment.created_at,
    }));

const reviewPart = (review: GithubMaterialReview): Option.Option<SourceMaterialPart> =>
  Option.map(Option.fromNullable(sourceMaterialBody(review.body)), (text) => ({
    partId: `review:${review.id}`,
    kind: "comment",
    author: review.user?.login ?? null,
    bot: isBot(review.user),
    url: review.html_url,
    text,
    createdAt: sourceMaterialText(review.submitted_at),
  }));

const byCreatedAt = Order.mapInput(
  Order.string,
  (part: SourceMaterialPart) => part.createdAt ?? "",
);

export interface ReadGithubMaterialOptions {
  readonly client: HttpClient.HttpClient;
  readonly target: GithubReferenceTarget;
}

export const readGithubMaterial = Effect.fn("GithubReferences.readMaterial")(function* ({
  client,
  target,
}: ReadGithubMaterialOptions) {
  if (!isMaterialTarget(target)) {
    return yield* new SourceMaterialUnsupported({ provider: "github", kind: target.kind });
  }

  const repo = `/repos/${target.owner}/${target.repo}`;
  const issue = yield* client
    .execute(HttpClientRequest.get(`${GITHUB_API_BASE}${repo}/issues/${target.number}`))
    .pipe(
      Effect.flatMap(readGithubReferenceResponse),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(GithubMaterialIssue)),
    );
  const comments = yield* readPaged(
    client,
    `${repo}/issues/${target.number}/comments`,
    GithubMaterialComment,
  );
  const reviewComments = yield* target.kind === "pull_request"
    ? readPaged(client, `${repo}/pulls/${target.number}/comments`, GithubMaterialComment)
    : Effect.succeed<PagedRead<GithubMaterialComment>>({ items: [], truncated: false });
  const reviews = yield* target.kind === "pull_request"
    ? readPaged(client, `${repo}/pulls/${target.number}/reviews`, GithubMaterialReview)
    : Effect.succeed<PagedRead<GithubMaterialReview>>({ items: [], truncated: false });

  const body = Option.map(
    Option.fromNullable(sourceMaterialBody(issue.body)),
    (text): SourceMaterialPart => ({
      partId: "body",
      kind: "body",
      author: issue.user?.login ?? null,
      bot: isBot(issue.user),
      url: issue.html_url,
      text,
      createdAt: issue.created_at,
    }),
  );
  const discussion = Array.sort(
    [
      ...Array.filterMap(comments.items, commentPart("comment")),
      ...Array.filterMap(reviewComments.items, commentPart("review-comment")),
      ...Array.filterMap(reviews.items, reviewPart),
    ],
    byCreatedAt,
  );

  return {
    parts: [...Option.toArray(body), ...discussion],
    omittedKinds:
      comments.truncated || reviewComments.truncated || reviews.truncated ? ["comment"] : [],
  } satisfies SourceMaterial;
});
