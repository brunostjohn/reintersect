import type { ActivitySession } from "@reintersect/database";
import type { AddressedExternalReferenceTarget } from "#schema/connectorReferences";
import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
} from "#schema/externalReferences/index";
import type { WebCrawlRequester, WebCrawlTrigger } from "#services/webReferences/index";
import type { ResolvedExternalReference } from "./resolution";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, type Duration, Effect, Match, Option } from "effect";
import { connectorLinkOfTarget } from "#schema/connectorReferences";
import { snapshotOfReferenceDetails } from "#schema/connectorResourceProjection";
import { ExternalReferenceUnavailable } from "#schema/externalReferences/index";
import { AppReferences } from "#services/apps/references/service";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import { ReintersectReferences } from "#services/reintersectReferences/index";
import { WebReferences } from "#services/webReferences/index";
import { canonicalResolvedRef, migrateConnectorResourceRef } from "./canonical";
import { snapshotWriteOf } from "./details";
import { keepsGrantedIntegration } from "./integrationAccess";
import { referenceContextRevision } from "./revision";
import { connectorResourceWriteUnchanged } from "./unchanged";

export * from "./canonical";
export * from "./integrationAccess";
export * from "./memberAccess";
export * from "./resolution";
export * from "./revision";
export * from "./unchanged";

const DEFAULT_WEB_CRAWL_TRIGGER: WebCrawlTrigger = "sweep";

export interface ResolveExternalReferenceOptions {
  readonly budget?: Duration.DurationInput;
  readonly orgId: string;
  readonly target: ExternalReferenceTarget;
  readonly requestedBy?: WebCrawlRequester;
  readonly trigger?: WebCrawlTrigger;
  readonly session?: ActivitySession;
}

export interface ConnectorResourceStatus {
  readonly details: unknown;
  readonly state: string | null;
}

export interface WriteConnectorResourceSnapshotOptions {
  readonly details: ExternalReferenceDetails;
  readonly from?: string;
  readonly now: Date;
  readonly organizationId: string;
  readonly target: ExternalReferenceTarget;
}

export interface WrittenConnectorResource {
  readonly externalRef: string;
  readonly next: ConnectorResourceStatus;
  readonly previous: ConnectorResourceStatus | null;
  readonly revision: ConnectorResourceRevision;
}

export interface ConnectorResourceRevision {
  readonly previous: string | null;
  readonly next: string;
}

const addressedTarget = (target: ExternalReferenceTarget, url: string) =>
  ({ ...target, url }) as AddressedExternalReferenceTarget;

export class ConnectorResources extends Effect.Service<ConnectorResources>()("ConnectorResources", {
  effect: Effect.gen(function* () {
    const db = yield* PrismaService;
    const github = yield* GithubReferences;
    const granola = yield* GranolaReferences;
    const linear = yield* LinearIssues;
    const reintersect = yield* ReintersectReferences;
    const web = yield* WebReferences;
    const appReferences = yield* Effect.serviceOption(AppReferences);

    const bodyRevisionOf = (details: ExternalReferenceDetails) =>
      details.provider === "web"
        ? db.webPage
            .findUnique({ where: { id: details.webPageId }, select: { contentHash: true } })
            .pipe(Effect.map((page) => page?.contentHash ?? null))
        : Effect.succeed(null);

    return {
      resolveExternalReference: Effect.fn("ConnectorResources.resolveExternalReference")(
        ({
          budget,
          orgId,
          requestedBy,
          session,
          target,
          trigger,
        }: ResolveExternalReferenceOptions) =>
          Match.value(target).pipe(
            Match.discriminatorsExhaustive("provider")({
              github: (githubTarget) =>
                github
                  .resolve({ orgId, target: githubTarget })
                  .pipe(
                    Effect.map(
                      (details): ResolvedExternalReference => ({ details, target: githubTarget }),
                    ),
                  ),
              linear: (linearTarget) =>
                linear
                  .resolve({ orgId, target: linearTarget })
                  .pipe(
                    Effect.map(
                      (details): ResolvedExternalReference => ({ details, target: linearTarget }),
                    ),
                  ),
              granola: (granolaTarget) =>
                granola.resolve({
                  orgId,
                  target: granolaTarget,
                  ...(budget === undefined ? {} : { budget }),
                }),
              web: (webTarget) =>
                web
                  .resolve({
                    orgId,
                    target: webTarget,
                    trigger: trigger ?? DEFAULT_WEB_CRAWL_TRIGGER,
                    ...(requestedBy === undefined ? {} : { requestedBy }),
                  })
                  .pipe(
                    Effect.map(
                      (details): ResolvedExternalReference => ({ details, target: webTarget }),
                    ),
                  ),
              reintersect: (reintersectTarget) =>
                reintersect
                  .resolve({
                    orgId,
                    target: reintersectTarget,
                    ...(session === undefined ? {} : { session }),
                  })
                  .pipe(
                    Effect.map(
                      (details): ResolvedExternalReference => ({
                        details,
                        target: reintersectTarget,
                      }),
                    ),
                  ),
              integration: (integrationTarget) =>
                Option.match(appReferences, {
                  onNone: () =>
                    Effect.fail(
                      new ExternalReferenceUnavailable({
                        message: "App references can't be resolved here.",
                      }),
                    ),
                  onSome: (references) =>
                    references.resolveTarget({
                      organizationId: orgId,
                      target: integrationTarget,
                      ...(session === undefined ? {} : { memberId: session.memberId }),
                    }),
                }),
            }),
          ),
      ),
      writeConnectorResourceSnapshot: Effect.fn(
        "ConnectorResources.writeConnectorResourceSnapshot",
      )(function* ({
        details,
        from,
        now,
        organizationId,
        target,
      }: WriteConnectorResourceSnapshotOptions) {
        const snapshot = snapshotOfReferenceDetails(details);
        const link = connectorLinkOfTarget(addressedTarget(target, snapshot.url));
        const storedRef = from ?? link.externalRef;
        const externalRef = yield* canonicalResolvedRef({
          externalRef: storedRef,
          organizationId,
          snapshot,
        }).pipe(Effect.provideService(PrismaService, db));
        const bodyRevision = yield* bodyRevisionOf(details);

        return yield* db.$transaction(
          Effect.gen(function* () {
            yield* db.$queryRaw(
              Prisma.sql`SELECT "id" FROM "ConnectorResource" WHERE "organizationId" = ${organizationId} AND ("externalRef" = ${storedRef} OR "externalRef" = ${externalRef}) FOR UPDATE`,
            );

            const stored = yield* db.connectorResource.findMany({
              where: {
                organizationId,
                externalRef: { in: Array.dedupe([storedRef, externalRef]) },
              },
              select: {
                details: true,
                externalRef: true,
                title: true,
                description: true,
                state: true,
                authorLogin: true,
                authorName: true,
                authorAvatarUrl: true,
                url: true,
                externalCreatedAt: true,
                externalUpdatedAt: true,
                webPageId: true,
                restricted: true,
                syncedAt: true,
                goneAt: true,
                resolveAttemptedAt: true,
                resolveAttempts: true,
              },
            });
            const movable = Array.findFirst(stored, (row) => row.externalRef === storedRef);
            const storedRow = Option.getOrNull(
              Option.orElse(movable, () =>
                Array.findFirst(stored, (row) => row.externalRef === externalRef),
              ),
            );
            const previous: ConnectorResourceStatus | null =
              storedRow === null ? null : { details: storedRow.details, state: storedRow.state };

            if (storedRow !== null && keepsGrantedIntegration(storedRow.details, details)) {
              const unchanged = referenceContextRevision({
                title: storedRow.title,
                description: storedRow.description,
                state: storedRow.state,
                details: storedRow.details,
                bodyRevision: null,
              });

              return {
                externalRef: storedRow.externalRef,
                next: { details: storedRow.details, state: storedRow.state },
                previous,
                revision: { previous: unchanged, next: unchanged },
              } satisfies WrittenConnectorResource;
            }

            const { carriedDetails, write } = snapshotWriteOf({
              snapshot,
              stored: storedRow,
              details,
              now,
            });
            const { syncedAt, ...content } = write;
            const contentUnchanged =
              storedRow !== null &&
              storedRow.externalRef === externalRef &&
              connectorResourceWriteUnchanged({ stored: storedRow, write: content, now });
            const unchanged =
              contentUnchanged &&
              connectorResourceWriteUnchanged({ stored: storedRow, write: { syncedAt }, now });

            yield* migrateConnectorResourceRef({
              from: storedRef,
              organizationId,
              to: externalRef,
            }).pipe(
              Effect.provideService(PrismaService, db),
              Effect.when(() => storedRef !== externalRef && Option.isSome(movable)),
            );

            const where = { organizationId_externalRef: { organizationId, externalRef } };

            yield* Effect.if(storedRow === null, {
              onTrue: () =>
                db.connectorResource.upsert({
                  where,
                  create: { organizationId, provider: link.provider, externalRef, ...write },
                  update: write,
                  select: { id: true },
                }),
              onFalse: () =>
                db.connectorResource.update({
                  where,
                  data: contentUnchanged ? { syncedAt } : write,
                  select: { id: true },
                }),
            }).pipe(Effect.unless(() => unchanged));

            return {
              externalRef,
              next: { details: carriedDetails, state: snapshot.state },
              previous,
              revision: {
                previous:
                  storedRow === null
                    ? null
                    : referenceContextRevision({
                        title: storedRow.title,
                        description: storedRow.description,
                        state: storedRow.state,
                        details: storedRow.details,
                        bodyRevision,
                      }),
                next: referenceContextRevision({
                  title: snapshot.title,
                  description: snapshot.description,
                  state: snapshot.state,
                  details: carriedDetails,
                  bodyRevision,
                }),
              },
            } satisfies WrittenConnectorResource;
          }),
        );
      }),
    };
  }),
}) {}
