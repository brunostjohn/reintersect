import type { Prisma } from "@reintersect/database";
import type {
  ConnectorMemoryEvent,
  ConnectorProvider,
  ConnectorResourceDetails,
} from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { ConnectorResourceDetailsSchema } from "@reintersect/effect/schema";
import { Effect, Match, Option, Schema } from "effect";
import { WriteBackSkippedError } from "#memory/writeBackProvider";

const POST_LINK_EVENT_ID = "post-link";

const POST_LINK_ACTION = "mentioned";

const RESOURCE_SELECT = {
  url: true,
  title: true,
  state: true,
  details: true,
  createdAt: true,
  updatedAt: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
} satisfies Prisma.ConnectorResourceSelect;

interface WriteBackResourceSpecifics {
  readonly github?: ConnectorMemoryEvent["github"];
  readonly linear?: ConnectorMemoryEvent["linear"];
}

const githubSpecifics = (details: ConnectorResourceDetails) =>
  details._tag === "github" && details.kind === "pull_request"
    ? Option.map(
        Option.all([
          Option.fromNullable(details.repositoryId),
          Option.fromNullable(details.repositoryFullName),
          Option.fromNullable(details.number),
        ]),
        ([repositoryId, repositoryFullName, number]): WriteBackResourceSpecifics => ({
          github: { repositoryId, repositoryFullName, number },
        }),
      )
    : Option.none<WriteBackResourceSpecifics>();

const linearSpecifics = (details: ConnectorResourceDetails) =>
  details._tag === "linear" && details.kind === "issue"
    ? Option.map(
        Option.all([Option.fromNullable(details.issueId), Option.fromNullable(details.teamId)]),
        ([issueId, teamId]): WriteBackResourceSpecifics => ({ linear: { issueId, teamId } }),
      )
    : Option.none<WriteBackResourceSpecifics>();

interface ProviderSpecificsOptions {
  readonly details: ConnectorResourceDetails;
  readonly provider: ConnectorProvider;
}

const providerSpecifics = ({ details, provider }: ProviderSpecificsOptions) =>
  Match.value(provider).pipe(
    Match.when("github", () => githubSpecifics(details)),
    Match.when("linear", () => linearSpecifics(details)),
    Match.when("granola", () => Option.none<WriteBackResourceSpecifics>()),
    Match.exhaustive,
  );

const resourceUnavailable = Effect.fail(
  new WriteBackSkippedError({
    message: "This connector item carries no details Reintersect can comment through.",
    reason: "not_connected",
  }),
);

export interface WriteBackResourceTarget {
  readonly event: ConnectorMemoryEvent;
  readonly state: Option.Option<string>;
}

export interface WriteBackResourceEventOptions {
  readonly externalRef: string;
  readonly organizationId: string;
  readonly provider: ConnectorProvider;
}

export const writeBackResourceEvent = Effect.fn("memory.writeBack.resourceEvent")(function* ({
  externalRef,
  organizationId,
  provider,
}: WriteBackResourceEventOptions) {
  const db = yield* PrismaService;

  const row = yield* db.connectorResource
    .findUnique({
      where: { organizationId_externalRef: { organizationId, externalRef } },
      select: RESOURCE_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(row)) return yield* resourceUnavailable;

  const resource = row.value;
  const specifics = Option.flatMap(
    Schema.decodeUnknownOption(ConnectorResourceDetailsSchema)(resource.details),
    (details) => providerSpecifics({ details, provider }),
  );

  if (Option.isNone(specifics)) return yield* resourceUnavailable;

  return {
    event: {
      provider,
      externalRef,
      eventId: POST_LINK_EVENT_ID,
      action: POST_LINK_ACTION,
      title: resource.title,
      body: "",
      comments: [],
      author: {},
      url: resource.url,
      createdAt: (resource.externalCreatedAt ?? resource.createdAt).toISOString(),
      updatedAt: (resource.externalUpdatedAt ?? resource.updatedAt).toISOString(),
      reintersectLinks: [],
      bodyLinks: [],
      ...specifics.value,
    },
    state: Option.fromNullable(resource.state),
  } satisfies WriteBackResourceTarget;
});
