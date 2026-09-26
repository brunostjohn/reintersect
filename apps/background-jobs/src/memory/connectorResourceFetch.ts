import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { ResolvedExternalReference } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import {
  connectorResourceLabel,
  connectorResourceRefDetails,
  targetOfConnectorResource,
} from "@reintersect/effect/schema";
import { ConnectorResources, knownConnectorLink } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe } from "effect";
import {
  CONNECTOR_RESOURCE_PROVIDER_BUDGET,
  refreshChangedReferenceContexts,
} from "#memory/connectorResourceResolve";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const CONNECTOR_RESOURCE_FETCH_CONCURRENCY = 2;

interface ResolveConnectorLinkOptions {
  readonly link: ConnectorResourceLink;
  readonly organizationId: string;
}

const resolveConnectorLink = Effect.fn("memory.connectorResourceFetch.resolve")(function* ({
  link,
  organizationId,
}: ResolveConnectorLinkOptions) {
  const resources = yield* ConnectorResources;

  const target = targetOfConnectorResource(link);

  if (Option.isNone(target)) {
    yield* Effect.logInfo("Skipped a connector reference that names no provider target", {
      externalRef: link.externalRef,
      organizationId,
      provider: link.provider,
    });

    return Option.none<ResolvedExternalReference>();
  }

  return yield* resources
    .resolveExternalReference({
      budget: CONNECTOR_RESOURCE_PROVIDER_BUDGET,
      orgId: organizationId,
      target: target.value,
    })
    .pipe(
      Effect.map(Option.some),
      Effect.catchAll((error) =>
        Effect.logWarning("Could not read a bound connector resource from its provider", {
          cause: error._tag,
          externalRef: link.externalRef,
          organizationId,
          provider: link.provider,
        }).pipe(Effect.as(Option.none<ResolvedExternalReference>())),
      ),
    );
});

interface EnsureOneOptions {
  readonly link: ConnectorResourceLink;
  readonly now: Date;
  readonly organizationId: string;
}

interface EnsuredResource {
  readonly link: ConnectorResourceLink;
  readonly placeholder: boolean;
}

const ensureOne = Effect.fn("memory.connectorResourceFetch.ensureOne")(function* ({
  link,
  now,
  organizationId,
}: EnsureOneOptions) {
  const db = yield* PrismaService;
  const resources = yield* ConnectorResources;

  const resolved = yield* resolveConnectorLink({ link, organizationId });

  if (Option.isSome(resolved)) {
    const written = yield* resources.writeConnectorResourceSnapshot({
      details: resolved.value.details,
      from: link.externalRef,
      now,
      organizationId,
      target: resolved.value.target,
    });
    const { externalRef } = written;

    yield* refreshChangedReferenceContexts({ organizationId, written });

    return {
      link: externalRef === link.externalRef ? link : { ...link, externalRef },
      placeholder: false,
    } satisfies EnsuredResource;
  }

  yield* db.connectorResource.upsert({
    where: { organizationId_externalRef: { organizationId, externalRef: link.externalRef } },
    create: {
      organizationId,
      provider: link.provider,
      externalRef: link.externalRef,
      url: link.url,
      title: connectorResourceLabel(link.externalRef),
      description: "",
      details: connectorResourceRefDetails(link),
      syncedAt: null,
    },
    update: {},
  });

  return { link, placeholder: true } satisfies EnsuredResource;
});

interface ReviveOneOptions {
  readonly link: ConnectorResourceLink;
  readonly organizationId: string;
}

const reviveOne = Effect.fn("memory.connectorResourceFetch.revive")(function* ({
  link,
  organizationId,
}: ReviveOneOptions) {
  const db = yield* PrismaService;

  yield* db.connectorResource.update({
    where: { organizationId_externalRef: { organizationId, externalRef: link.externalRef } },
    data: { goneAt: null, syncedAt: null, resolveAttemptedAt: null, resolveAttempts: 0 },
  });
  yield* Effect.logInfo("Revived a connector resource a conversation links again", {
    externalRef: link.externalRef,
    organizationId,
    provider: link.provider,
  });

  return { link, placeholder: true } satisfies EnsuredResource;
});

export interface EnsureConnectorResourcesOptions {
  readonly links: ReadonlyArray<ConnectorResourceLink>;
  readonly organizationId: string;
}

export const ensureConnectorResources = Effect.fn("memory.connectorResourceFetch.ensure")(
  function* ({ links, organizationId }: EnsureConnectorResourcesOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectorScheduling;

    const now = new Date(yield* Clock.currentTimeMillis);
    const known = yield* Effect.forEach(links, (link) =>
      knownConnectorLink({ link, organizationId }),
    );
    const candidates = pipe(
      known,
      Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
    );
    const stored = yield* db.connectorResource.findMany({
      where: {
        organizationId,
        externalRef: { in: Array.map(candidates, ({ externalRef }) => externalRef) },
      },
      select: { externalRef: true, goneAt: true, syncedAt: true },
    });

    const settled = yield* Effect.forEach(
      candidates,
      (link) => {
        const row = Array.findFirst(stored, (item) => item.externalRef === link.externalRef);

        if (Option.exists(row, ({ goneAt }) => goneAt !== null))
          return reviveOne({ link, organizationId });
        if (Option.exists(row, ({ syncedAt }) => syncedAt !== null))
          return Effect.succeed<EnsuredResource>({ link, placeholder: false });

        return ensureOne({ link, now, organizationId });
      },
      { concurrency: CONNECTOR_RESOURCE_FETCH_CONCURRENCY },
    );

    yield* Effect.forEach(
      Array.filter(settled, ({ placeholder }) => placeholder),
      ({ link }) =>
        scheduling.scheduleConnectorResourceSync({
          externalRef: link.externalRef,
          organizationId,
          reason: "placeholder",
        }),
      { discard: true },
    );

    return pipe(
      settled,
      Array.map(({ link }) => link),
      Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
    );
  },
);
