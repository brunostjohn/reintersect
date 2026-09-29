import type { SourceMaterial, SourceMaterialPart } from "#services/decisionSourceMaterial/types";
import { Array, Effect, Option, Order, Schema } from "effect";
import {
  ExternalReferenceNotFound,
  ExternalReferenceWorkspaceMismatch,
} from "#schema/externalReferences/index";
import { sourceMaterialBody, sourceMaterialText } from "#services/decisionSourceMaterial/types";
import { LinearGraphQLErrors, linearGraphQLFailure } from "./errors";

export const LINEAR_MATERIAL_OPENING_COMMENTS = 100;

export const LINEAR_MATERIAL_RECENT_COMMENTS = 101;

const LINEAR_MATERIAL_COMMENT_FIELDS =
  "nodes { id body url createdAt user { name displayName } botActor { name } }";

export const LINEAR_MATERIAL_QUERY = `query DecisionSourceMaterial($id: String!) {
  organization { id }
  issue(id: $id) {
    identifier url title description createdAt
    creator { name displayName }
    opening: comments(first: ${LINEAR_MATERIAL_OPENING_COMMENTS}, orderBy: createdAt) { ${LINEAR_MATERIAL_COMMENT_FIELDS} }
    recent: comments(last: ${LINEAR_MATERIAL_RECENT_COMMENTS}, orderBy: createdAt) { ${LINEAR_MATERIAL_COMMENT_FIELDS} }
  }
}`;

const NullableText = Schema.NullOr(Schema.String);

const LinearPerson = Schema.NullOr(
  Schema.Struct({
    name: Schema.optional(NullableText),
    displayName: Schema.optional(NullableText),
  }),
);

const LinearMaterialComment = Schema.Struct({
  id: Schema.String,
  body: Schema.String,
  url: Schema.optional(NullableText),
  createdAt: Schema.String,
  user: Schema.optional(LinearPerson),
  botActor: Schema.optional(Schema.NullOr(Schema.Struct({ name: Schema.optional(NullableText) }))),
});

export const LinearMaterialResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        issue: Schema.NullOr(
          Schema.Struct({
            identifier: Schema.String,
            url: Schema.String,
            title: Schema.String,
            description: NullableText,
            createdAt: Schema.optional(NullableText),
            creator: Schema.optional(LinearPerson),
            opening: Schema.Struct({ nodes: Schema.Array(LinearMaterialComment) }),
            recent: Schema.Struct({ nodes: Schema.Array(LinearMaterialComment) }),
          }),
        ),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

type LinearMaterialResponse = typeof LinearMaterialResponse.Type;
type LinearMaterialComment = typeof LinearMaterialComment.Type;
type LinearMaterialIssue = NonNullable<NonNullable<LinearMaterialResponse["data"]>["issue"]>;

interface LinearMaterialVariables {
  readonly id: string;
}

export interface ReadLinearMaterialPagesOptions<E> {
  readonly accountExternalId: string;
  readonly identifier: string;
  readonly send: (variables: LinearMaterialVariables) => Effect.Effect<LinearMaterialResponse, E>;
}

const personName = (person: typeof LinearPerson.Type | undefined) =>
  sourceMaterialText(person?.displayName) ?? sourceMaterialText(person?.name);

const commentPart = (comment: LinearMaterialComment): Option.Option<SourceMaterialPart> =>
  Option.map(Option.fromNullable(sourceMaterialBody(comment.body)), (text) => ({
    partId: `comment:${comment.id}`,
    kind: "comment",
    author: personName(comment.user) ?? sourceMaterialText(comment.botActor?.name),
    bot: !comment.user && comment.botActor != null,
    url: sourceMaterialText(comment.url),
    text,
    createdAt: comment.createdAt,
  }));

const bodyPart = (issue: LinearMaterialIssue): Option.Option<SourceMaterialPart> =>
  Option.map(Option.fromNullable(sourceMaterialBody(issue.description)), (text) => ({
    partId: "body",
    kind: "body",
    author: personName(issue.creator),
    bot: false,
    url: issue.url,
    text,
    createdAt: sourceMaterialText(issue.createdAt),
  }));

const readIssue = (
  options: { readonly accountExternalId: string },
  response: LinearMaterialResponse,
) =>
  Effect.gen(function* () {
    if (response.errors !== undefined && response.errors.length > 0) {
      return yield* Effect.fail(linearGraphQLFailure(response.errors, "issue"));
    }
    if (response.data?.organization.id !== options.accountExternalId) {
      return yield* new ExternalReferenceWorkspaceMismatch({
        message: "Issue belongs to a different Linear workspace",
      });
    }

    return yield* Option.match(Option.fromNullable(response.data.issue), {
      onNone: () =>
        Effect.fail(
          new ExternalReferenceNotFound({ message: "Issue was not found or is inaccessible" }),
        ),
      onSome: (issue) => Effect.succeed(issue),
    });
  });

const byCreatedAt = Order.mapInput(
  Order.string,
  (comment: LinearMaterialComment) => comment.createdAt,
);

export const readLinearIssueMaterial = <E>(options: ReadLinearMaterialPagesOptions<E>) =>
  Effect.gen(function* () {
    const issue = yield* options
      .send({ id: options.identifier })
      .pipe(Effect.flatMap((response) => readIssue(options, response)));
    const openingIds = new Set(Array.map(issue.opening.nodes, (comment) => comment.id));
    const overlaps = Array.some(issue.recent.nodes, (comment) => openingIds.has(comment.id));
    const complete =
      issue.opening.nodes.length < LINEAR_MATERIAL_OPENING_COMMENTS ||
      issue.recent.nodes.length < LINEAR_MATERIAL_RECENT_COMMENTS ||
      overlaps;
    const comments = Array.sort(
      Array.dedupeWith(
        [...issue.opening.nodes, ...issue.recent.nodes],
        (left, right) => left.id === right.id,
      ),
      byCreatedAt,
    );

    return {
      parts: [...Option.toArray(bodyPart(issue)), ...Array.filterMap(comments, commentPart)],
      omittedKinds: complete ? [] : ["comment"],
    } satisfies SourceMaterial;
  });
