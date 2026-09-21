import type { ReadLinearAssigneeMembershipOptions, SearchLinearIssuesOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import {
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
} from "#schema/externalReferences/index";
import { LinearGraphQLErrors, linearGraphQLFailure } from "./errors";

export const readLinearAssigneeId = Effect.fn("linearIssues.readAssigneeId")(function* ({
  orgId,
  memberId,
}: Pick<SearchLinearIssuesOptions, "orgId" | "memberId">) {
  const db = yield* PrismaService;

  return yield* db.integrationConnection
    .findFirst({
      where: { memberId, provider: "Linear", member: { organizationId: orgId } },
      select: {
        accountExternalId: true,
        linearProviderSpecifics: { select: { revokedAt: true } },
      },
    })
    .pipe(
      Effect.mapError(
        () =>
          new ExternalReferenceUnavailable({ message: "Unable to read your Linear connection" }),
      ),
      Effect.andThen((connection) =>
        Option.fromNullable(connection).pipe(
          Option.filter(
            ({ linearProviderSpecifics }) =>
              linearProviderSpecifics !== null && !linearProviderSpecifics.revokedAt,
          ),
          Option.flatMap((linked) => Option.fromNullable(linked.accountExternalId)),
          Option.filter((id) => id.length > 0),
        ),
      ),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new LinearAccountRequired({
            message: "Connect your Linear account to find issues assigned to you",
          }),
        ),
      ),
    );
});

export const LINEAR_ASSIGNEE_QUERY = `query ExternalReferenceAssignee($filter: UserFilter!) {
  organization { id }
  users(first: 1, filter: $filter) { nodes { id } }
}`;

export const LinearAssigneeResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        users: Schema.Struct({
          nodes: Schema.Array(Schema.Struct({ id: Schema.String })).pipe(Schema.maxItems(1)),
        }),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

export const readLinearAssigneeMembership = Effect.fn("linearIssues.readAssigneeMembership")(
  function* ({ response, accountExternalId, assigneeId }: ReadLinearAssigneeMembershipOptions) {
    if (response.errors?.length) return yield* linearGraphQLFailure(response.errors);
    if (!response.data)
      return yield* new ExternalReferenceUnavailable({
        message: "Unable to verify your Linear account",
      });
    if (response.data.organization.id !== accountExternalId)
      return yield* new ExternalReferenceWorkspaceMismatch({
        message: "Search does not belong to the connected Linear workspace",
      });
    if (!Array.some(response.data.users.nodes, (user) => user.id === assigneeId))
      return yield* new LinearAccountWorkspaceMismatch({
        message:
          "Your linked Linear account is not available in this workspace. Connect an account in the workspace to find your assigned issues.",
      });
  },
);
