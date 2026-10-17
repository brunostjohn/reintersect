import type { ConnectorMemoryEvent, ConnectorResourceRemoved } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import {
  connectorResourceRefDetails,
  integrationProviderOfTarget,
} from "@reintersect/effect/schema";
import {
  connectorResourceDetails,
  connectorResourceWriteUnchanged,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, pipe, Record } from "effect";
import { scheduleWorkStateChange } from "#circleChat/status/work";
import { bindableConnectorPostIds } from "#memory/connectorResourceLinks";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const GITHUB_RESOURCE_STATES: Record.ReadonlyRecord<string, string> = {
  opened: "open",
  merged: "merged",
  closed: "closed",
};

const githubResourceState = (action: string) => Record.get(GITHUB_RESOURCE_STATES, action);

export const connectorResourceState = (event: ConnectorMemoryEvent) =>
  Match.value(event.provider).pipe(
    Match.when("github", () => githubResourceState(event.action)),
    Match.when("granola", () => Option.none<string>()),
    Match.when("linear", () => Option.fromNullable(event.linear?.state)),
    Match.exhaustive,
  );

export const connectorResourceProvider = (event: ConnectorMemoryEvent) =>
  integrationProviderOfTarget(event.provider);

const RESOURCE_ACTIONS: ReadonlyArray<string> = [
  "opened",
  "updated",
  "merged",
  "closed",
  "created",
  "imported",
  "generated",
  "edited",
  "access_granted",
];

export const eventDescribesResource = (action: string) => Array.contains(RESOURCE_ACTIONS, action);

const optionalDetails = (event: ConnectorMemoryEvent) =>
  Option.match(connectorResourceDetails(event), {
    onNone: () => ({}),
    onSome: (details) => ({ details }),
  });

const optionalState = (event: ConnectorMemoryEvent) =>
  Option.match(connectorResourceState(event), {
    onNone: () => ({}),
    onSome: (state) => ({ state }),
  });

interface ResourceWriteOptions {
  readonly event: ConnectorMemoryEvent;
  readonly now: Date;
}

export const connectorResourceWrite = ({ event, now }: ResourceWriteOptions) =>
  eventDescribesResource(event.action)
    ? {
        title: event.title,
        description: event.body,
        url: event.url,
        authorLogin: event.author.login ?? null,
        authorName: event.author.name ?? null,
        authorAvatarUrl: event.author.avatarUrl ?? null,
        externalCreatedAt: new Date(event.createdAt),
        externalUpdatedAt: new Date(event.updatedAt),
        syncedAt: now,
        ...optionalState(event),
        ...optionalDetails(event),
      }
    : { title: event.title };

export interface ConnectorResourceEventOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

export const upsertConnectorResource = Effect.fn("memory.connectorResources.upsert")(function* ({
  event,
  organizationId,
}: ConnectorResourceEventOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const write = connectorResourceWrite({ event, now });
  const provider = connectorResourceProvider(event);
  const where = {
    organizationId_externalRef: { organizationId, externalRef: event.externalRef },
  };
  const unchanged = yield* db.connectorResource
    .findUnique({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        url: true,
        authorLogin: true,
        authorName: true,
        authorAvatarUrl: true,
        externalCreatedAt: true,
        externalUpdatedAt: true,
        syncedAt: true,
        state: true,
        details: true,
      },
    })
    .pipe(
      Effect.map((stored) =>
        Option.filter(Option.fromNullable(stored), (row) =>
          connectorResourceWriteUnchanged({ stored: row, write, now }),
        ),
      ),
    );

  if (Option.isSome(unchanged)) return unchanged.value.id;

  const { id } = yield* db.connectorResource.upsert({
    where,
    create: {
      organizationId,
      provider,
      externalRef: event.externalRef,
      url: event.url,
      description: "",
      details: Option.getOrElse(connectorResourceDetails(event), () =>
        connectorResourceRefDetails({ externalRef: event.externalRef, provider, url: event.url }),
      ),
      ...write,
    },
    update: write,
    select: { id: true },
  });

  return id;
});

const bindLinkedPosts = Effect.fn("memory.connectorResources.bindLinked")(function* ({
  event,
  organizationId,
}: ConnectorResourceEventOptions) {
  const db = yield* PrismaService;

  const linked = yield* bindableConnectorPostIds({ event, organizationId });

  if (Array.isEmptyReadonlyArray(linked)) return;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: linked }, team: { orgId: organizationId } },
    select: { id: true },
  });

  yield* Effect.forEach(
    posts,
    ({ id }) =>
      db.postResource.upsert({
        where: { postId_externalRef: { postId: id, externalRef: event.externalRef } },
        create: {
          organizationId,
          postId: id,
          provider: connectorResourceProvider(event),
          externalRef: event.externalRef,
          boundBy: "tool",
        },
        update: {},
      }),
    { discard: true },
  );
});

const RESOURCE_STATUS_SELECT = { state: true, details: true } as const;

export const syncConnectorResources = Effect.fn("memory.connectorResources.sync")(function* ({
  event,
  organizationId,
}: ConnectorResourceEventOptions) {
  const db = yield* PrismaService;

  const previous = yield* db.connectorResource.findUnique({
    where: { organizationId_externalRef: { organizationId, externalRef: event.externalRef } },
    select: RESOURCE_STATUS_SELECT,
  });
  const connectorResourceId = yield* upsertConnectorResource({ event, organizationId });

  yield* bindLinkedPosts({ event, organizationId });

  const next = yield* db.connectorResource.findUnique({
    where: { id: connectorResourceId },
    select: RESOURCE_STATUS_SELECT,
  });

  yield* Effect.transposeMapOption(Option.fromNullable(next), (written) =>
    scheduleWorkStateChange({
      organizationId,
      externalRef: event.externalRef,
      previous: Option.fromNullable(previous),
      next: written,
      atMs: new Date(event.updatedAt).getTime(),
    }),
  );

  return connectorResourceId;
});

export interface RemoveConnectorResourceOptions {
  readonly event: ConnectorResourceRemoved;
  readonly organizationId: string;
}

export interface RetractResourceMemoriesOptions {
  readonly externalRef: string;
  readonly organizationId: string;
}

export const retractConnectorResourceMemories = Effect.fn("memory.connectorResources.retract")(
  function* ({ externalRef, organizationId }: RetractResourceMemoriesOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectorScheduling;

    const sourced = yield* db.agentMemoryProvenance.findMany({
      where: { externalRef, memory: { organizationId } },
      select: { memoryId: true },
    });

    if (Array.isEmptyReadonlyArray(sourced)) return;

    const provenance = yield* db.agentMemoryProvenance.findMany({
      where: {
        memoryId: { in: Array.dedupe(Array.map(sourced, ({ memoryId }) => memoryId)) },
      },
      select: { memoryId: true, externalRef: true },
    });
    const memoryIds = pipe(
      provenance,
      Array.groupBy(({ memoryId }) => memoryId),
      Record.filter((rows) => rows.every((row) => row.externalRef === externalRef)),
      Record.keys,
    );

    if (Array.isEmptyReadonlyArray(memoryIds)) return;

    yield* scheduling.scheduleConnectorMemoryRetraction({ externalRef, memoryIds, organizationId });
  },
);

export const removeConnectorResource = Effect.fn("memory.connectorResources.remove")(function* ({
  event,
  organizationId,
}: RemoveConnectorResourceOptions) {
  const db = yield* PrismaService;

  yield* retractConnectorResourceMemories({ externalRef: event.externalRef, organizationId });

  const now = new Date(yield* Clock.currentTimeMillis);
  const { count } = yield* db.connectorResource.updateMany({
    where: { organizationId, externalRef: event.externalRef, goneAt: null },
    data: { goneAt: now },
  });

  yield* Effect.logInfo("Tombstoned the connector resource its provider deleted", {
    externalRef: event.externalRef,
    organizationId,
    provider: event.provider,
    removed: count,
  });
});

export interface ConnectorResourceGoneOptions {
  readonly externalRef: string;
  readonly organizationId: string;
}

export const connectorResourceGone = Effect.fn("memory.connectorResources.gone")(function* ({
  externalRef,
  organizationId,
}: ConnectorResourceGoneOptions) {
  const db = yield* PrismaService;

  const row = yield* db.connectorResource.findUnique({
    where: { organizationId_externalRef: { organizationId, externalRef } },
    select: { goneAt: true },
  });

  return Option.exists(Option.fromNullable(row), ({ goneAt }) => goneAt !== null);
});
