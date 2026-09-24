import type { AddressedExternalReferenceTarget } from "#schema/connectorReferences";
import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
} from "#schema/externalReferences/index";
import type { ResolvedExternalReference } from "./resolution";
import { PrismaService } from "@reintersect/database";
import { Array, type Duration, Effect, Match, Option } from "effect";
import { connectorLinkOfTarget } from "#schema/connectorReferences";
import { snapshotOfReferenceDetails } from "#schema/connectorResourceProjection";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import { canonicalResolvedRef, knownGranolaTarget, migrateConnectorResourceRef } from "./canonical";
import { withCarriedAuthors, withCarriedIdentifiers } from "./details";

export * from "./canonical";
export * from "./resolution";

export interface ResolveExternalReferenceOptions {
  readonly budget?: Duration.DurationInput;
  readonly orgId: string;
  readonly target: ExternalReferenceTarget;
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
}

const addressedTarget = (target: ExternalReferenceTarget, url: string) =>
  ({ ...target, url }) as AddressedExternalReferenceTarget;

export class ConnectorResources extends Effect.Service<ConnectorResources>()("ConnectorResources", {
  effect: Effect.gen(function* () {
    const db = yield* PrismaService;
    const github = yield* GithubReferences;
    const granola = yield* GranolaReferences;
    const linear = yield* LinearIssues;

    return {
      resolveExternalReference: Effect.fn("ConnectorResources.resolveExternalReference")(
        ({ budget, orgId, target }: ResolveExternalReferenceOptions) =>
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
                knownGranolaTarget({ organizationId: orgId, target: granolaTarget }).pipe(
                  Effect.provideService(PrismaService, db),
                  Effect.orElseSucceed(() => granolaTarget),
                  Effect.flatMap((known) =>
                    granola.resolve({
                      orgId,
                      target: known,
                      ...(budget === undefined ? {} : { budget }),
                    }),
                  ),
                  Effect.map((resolved): ResolvedExternalReference => resolved),
                ),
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
        const stored = yield* db.connectorResource.findMany({
          where: {
            organizationId,
            externalRef: { in: Array.dedupe([storedRef, externalRef]) },
          },
          select: {
            details: true,
            externalRef: true,
            state: true,
            authorLogin: true,
            authorName: true,
            authorAvatarUrl: true,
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
        const carriedDetails = withCarriedIdentifiers(previous?.details, snapshot.details);
        const write = {
          ...snapshot,
          ...withCarriedAuthors(storedRow, snapshot),
          details: carriedDetails,
          syncedAt: now,
          goneAt: null,
          resolveAttemptedAt: null,
          resolveAttempts: 0,
        };

        yield* db.$transaction(
          Effect.gen(function* () {
            yield* migrateConnectorResourceRef({
              from: storedRef,
              organizationId,
              to: externalRef,
            }).pipe(
              Effect.provideService(PrismaService, db),
              Effect.when(() => storedRef !== externalRef && Option.isSome(movable)),
            );

            yield* db.connectorResource.upsert({
              where: { organizationId_externalRef: { organizationId, externalRef } },
              create: { organizationId, provider: link.provider, externalRef, ...write },
              update: write,
            });
          }),
        );

        return {
          externalRef,
          next: { details: carriedDetails, state: snapshot.state },
          previous,
        } satisfies WrittenConnectorResource;
      }),
    };
  }),
}) {}
