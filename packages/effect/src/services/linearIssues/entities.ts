import type {
  ReadLinearCycleDetailsOptions,
  ReadLinearProjectDetailsOptions,
  ReadLinearTeamCycleDetailsOptions,
} from "./types";
import { Array, Effect, Option, Schema } from "effect";
import {
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
} from "#schema/externalReferences/index";
import { LinearCycleDetails, LinearProjectDetails } from "#schema/externalReferences/linear";
import {
  isLinearEntityNotFound,
  LINEAR_ENTITY_SUBJECTS,
  LinearGraphQLErrors,
  linearGraphQLFailure,
} from "./errors";
import {
  LINEAR_NAME_LIMIT,
  LINEAR_TEAM_LIMIT,
  LINEAR_URL_LIMIT,
  linearCount,
  linearDate,
  linearId,
  linearName,
  linearProgress,
  linearTimestamp,
  linearUrl,
} from "./values";

const NullableText = Schema.NullOr(Schema.String);
const OptionalText = Schema.optional(NullableText);

export const LINEAR_PROJECT_QUERY = `query ExternalReferenceProject($id: String!) {
  organization { id }
  project(id: $id) {
    id name url description progress startDate targetDate
    issueCountHistory
    status { name }
    lead { id name avatarUrl }
    teams(first: ${LINEAR_TEAM_LIMIT}) { nodes { id key name } }
  }
}`;

const CYCLE_FIELDS = `id name number startsAt endsAt progress
    issueCountHistory completedIssueCountHistory
    team { id key name }`;

export const LINEAR_CYCLE_QUERY = `query ExternalReferenceCycle($id: String!) {
  organization { id }
  cycle(id: $id) {
    ${CYCLE_FIELDS}
  }
}`;

export const LINEAR_TEAM_CYCLE_QUERY = `query ExternalReferenceTeamCycle($team: String!, $number: Float!) {
  organization { id }
  cycles(filter: { team: { key: { eqIgnoreCase: $team } }, number: { eq: $number } }, first: 1) {
    nodes {
      ${CYCLE_FIELDS}
    }
  }
}`;

const LINEAR_CYCLE_IDENTITY = /^([A-Za-z][A-Za-z0-9]*)-([1-9][0-9]*)$/;

export const parseLinearCycleIdentity = (value: string) => {
  const match = LINEAR_CYCLE_IDENTITY.exec(value);
  const number = match ? Number(match[2]) : Number.NaN;
  if (!(match?.[1] && Number.isSafeInteger(number))) return;

  return { team: match[1].toUpperCase(), number };
};

export const LinearProjectResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        project: Schema.NullOr(
          Schema.Struct({
            id: Schema.String,
            name: Schema.String,
            url: Schema.String,
            description: OptionalText,
            progress: Schema.optional(Schema.NullOr(Schema.Number)),
            startDate: OptionalText,
            targetDate: OptionalText,
            issueCountHistory: Schema.optional(Schema.Array(Schema.Number)),
            status: Schema.optional(Schema.NullOr(Schema.Struct({ name: Schema.String }))),
            lead: Schema.optional(
              Schema.NullOr(
                Schema.Struct({
                  id: Schema.String,
                  name: Schema.String,
                  avatarUrl: OptionalText,
                }),
              ),
            ),
            teams: Schema.optional(
              Schema.NullOr(
                Schema.Struct({
                  nodes: Schema.Array(
                    Schema.Struct({ id: Schema.String, key: Schema.String, name: Schema.String }),
                  ),
                }),
              ),
            ),
          }),
        ),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

const LinearCycleFields = Schema.Struct({
  id: Schema.String,
  name: NullableText,
  number: Schema.Number.pipe(Schema.int(), Schema.nonNegative()),
  startsAt: OptionalText,
  endsAt: OptionalText,
  progress: Schema.optional(Schema.NullOr(Schema.Number)),
  issueCountHistory: Schema.optional(Schema.Array(Schema.Number)),
  completedIssueCountHistory: Schema.optional(Schema.Array(Schema.Number)),
  team: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.String, key: Schema.String, name: Schema.String })),
  ),
});

export const LinearCycleResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        cycle: Schema.NullOr(LinearCycleFields),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

export const LinearTeamCycleResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        cycles: Schema.Struct({ nodes: Schema.Array(LinearCycleFields) }),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

const latestCount = (history: ReadonlyArray<number> | undefined) =>
  linearCount(Option.getOrUndefined(Array.last(history ?? [])));

interface RequireLinearEntityOptions<A, D> {
  readonly response: {
    readonly data?: D | null | undefined;
    readonly errors?: typeof LinearGraphQLErrors.Type | undefined;
  };
  readonly accountExternalId: string;
  readonly entity: "cycle" | "project";
  readonly node: (data: D) => A | null | undefined;
}

const requireLinearEntity = <
  A extends { readonly id: string },
  D extends { readonly organization: { readonly id: string } },
>({
  response,
  accountExternalId,
  entity,
  node,
}: RequireLinearEntityOptions<A, D>) =>
  Effect.gen(function* () {
    const subject = LINEAR_ENTITY_SUBJECTS[entity];
    const notFound = () =>
      new ExternalReferenceNotFound({ message: `${subject} was not found or is inaccessible` });

    if (!response.data && response.errors && isLinearEntityNotFound(response.errors, entity)) {
      return yield* notFound();
    }
    if (response.errors?.length) return yield* linearGraphQLFailure(response.errors, entity);
    if (!response.data) {
      return yield* new ExternalReferenceUnavailable({
        message: `Linear could not resolve this ${entity}`,
      });
    }
    if (response.data.organization.id !== accountExternalId) {
      return yield* new ExternalReferenceWorkspaceMismatch({
        message: `${subject} does not belong to the connected Linear workspace`,
      });
    }

    const found = node(response.data);
    const id = linearId(found?.id);

    if (!(found && id)) return yield* notFound();

    return { found, id };
  });

export const readLinearProjectDetails = Effect.fn("linearIssues.readProjectDetails")(function* ({
  response,
  accountExternalId,
}: ReadLinearProjectDetailsOptions) {
  const { found: project, id } = yield* requireLinearEntity({
    response,
    accountExternalId,
    entity: "project",
    node: (data) => data.project,
  });

  return LinearProjectDetails.make({
    provider: "linear",
    kind: "project",
    id,
    name: project.name.slice(0, LINEAR_NAME_LIMIT),
    url: project.url.slice(0, LINEAR_URL_LIMIT),
    description: project.description?.slice(0, 1200) ?? null,
    state: linearName(project.status?.name),
    progress: linearProgress(project.progress),
    lead: linearName(project.lead?.name),
    startDate: linearDate(project.startDate),
    targetDate: linearDate(project.targetDate),
    teams: Array.map(Array.take(project.teams?.nodes ?? [], LINEAR_TEAM_LIMIT), (team) =>
      team.name.slice(0, LINEAR_NAME_LIMIT),
    ),
    issueCount: latestCount(project.issueCountHistory),
    leadAvatarUrl: linearUrl(project.lead?.avatarUrl),
  });
});

export const readLinearCycleDetails = Effect.fn("linearIssues.readCycleDetails")(function* ({
  response,
  accountExternalId,
  url,
}: ReadLinearCycleDetailsOptions) {
  const { found: cycle, id } = yield* requireLinearEntity({
    response,
    accountExternalId,
    entity: "cycle",
    node: (data) => data.cycle,
  });

  const total = latestCount(cycle.issueCountHistory);
  const completed = latestCount(cycle.completedIssueCountHistory);

  return LinearCycleDetails.make({
    provider: "linear",
    kind: "cycle",
    id,
    name: linearName(cycle.name),
    number: cycle.number,
    url: linearUrl(url),
    startsAt: linearTimestamp(cycle.startsAt),
    endsAt: linearTimestamp(cycle.endsAt),
    progress: linearProgress(cycle.progress),
    team: linearName(cycle.team?.name),
    issueCounts: total === null || completed === null ? null : { total, completed },
  });
});

export const readLinearTeamCycleDetails = Effect.fn("linearIssues.readTeamCycleDetails")(
  function* ({ response, accountExternalId, url }: ReadLinearTeamCycleDetailsOptions) {
    if (response.errors?.length) return yield* linearGraphQLFailure(response.errors, "cycle");
    if (!response.data) {
      return yield* new ExternalReferenceUnavailable({
        message: "Linear could not resolve this cycle",
      });
    }

    const [cycle] = response.data.cycles.nodes;

    return yield* readLinearCycleDetails({
      response: { data: { organization: response.data.organization, cycle: cycle ?? null } },
      accountExternalId,
      url,
    });
  },
);
