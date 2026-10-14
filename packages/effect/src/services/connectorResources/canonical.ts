import type { ConnectorResourceLink } from "#schema/connectorEvents";
import type { ConnectorResourceSnapshot } from "#schema/connectorResources";
import type { GranolaReferenceTarget } from "#schema/externalReferences/granola";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, Schema } from "effect";
import {
  granolaDocumentRef,
  granolaNoteRef,
  parseGranolaApiNoteRef,
  parseGranolaDocumentRef,
  parseGranolaShareRef,
} from "#schema/connectorEvents";
import { ConnectorResourceGranolaDetailsSchema } from "#schema/connectorResources";
import { granolaShareUrl, isGranolaNoteIdentifier } from "#schema/externalReferences/granola";
import { getGranolaShareDocumentId } from "#services/workspaceIntegrations/adapters/granola/note";

const granolaDetailsNoteId = (details: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ConnectorResourceGranolaDetailsSchema)(details),
    Option.flatMapNullable(({ noteId }) => noteId),
  );

const granolaTransientRef = (externalRef: string) =>
  Option.orElse(parseGranolaDocumentRef(externalRef), () => parseGranolaShareRef(externalRef));

const granolaDocumentLink = Effect.fn("connectorResources.canonical.documentLink")(
  (link: ConnectorResourceLink) =>
    Option.match(parseGranolaShareRef(link.externalRef), {
      onNone: () => Effect.succeed(link),
      onSome: (shareToken) =>
        getGranolaShareDocumentId(shareToken).pipe(
          Effect.map(
            Option.match({
              onNone: () => link,
              onSome: (documentId): ConnectorResourceLink => ({
                ...link,
                externalRef: granolaDocumentRef(documentId),
                url: granolaShareUrl(documentId),
              }),
            }),
          ),
          Effect.catchTag("IntegrationAdapterError", (error) =>
            Effect.logWarning("Could not read the document a Granola share link points at", {
              cause: error.cause._tag,
            }).pipe(Effect.as(link)),
          ),
        ),
    }),
);

export interface StoredGranolaNoteOptions {
  readonly organizationId: string;
  readonly url: string;
}

export interface StoredGranolaNote {
  readonly externalRef: string;
  readonly noteId: string;
}

export const storedGranolaNote = Effect.fn("connectorResources.canonical.storedNote")(function* ({
  organizationId,
  url,
}: StoredGranolaNoteOptions) {
  const db = yield* PrismaService;

  const stored = yield* db.connectorResource.findFirst({
    where: { organizationId, provider: "Granola", url },
    select: { details: true, externalRef: true },
    orderBy: { syncedAt: { sort: "desc", nulls: "last" } },
  });

  return Option.flatMap(Option.fromNullable(stored), (row) =>
    Option.map(
      Option.orElse(parseGranolaApiNoteRef(row.externalRef), () =>
        granolaDetailsNoteId(row.details),
      ),
      (noteId): StoredGranolaNote => ({ externalRef: row.externalRef, noteId }),
    ),
  );
});

export interface KnownGranolaTargetOptions {
  readonly organizationId: string;
  readonly target: GranolaReferenceTarget;
}

export const knownGranolaTarget = Effect.fn("connectorResources.canonical.knownNoteTarget")(
  function* ({ organizationId, target }: KnownGranolaTargetOptions) {
    if (target.kind !== "note" || isGranolaNoteIdentifier(target.identifier)) return target;

    const stored = yield* storedGranolaNote({
      organizationId,
      url: granolaShareUrl(target.identifier),
    });

    return Option.match(stored, {
      onNone: () => target,
      onSome: ({ noteId }): GranolaReferenceTarget => ({
        ...target,
        identifier: noteId,
        url: granolaShareUrl(noteId),
      }),
    });
  },
);

export const canonicalConnectorRef = (
  externalRef: string,
  snapshot: Option.Option<ConnectorResourceSnapshot>,
) =>
  Option.getOrElse(
    Option.flatMap(granolaTransientRef(externalRef), () =>
      Option.flatMap(snapshot, ({ details }) =>
        details._tag === "granola"
          ? Option.map(Option.fromNullable(details.noteId), granolaNoteRef)
          : Option.none<string>(),
      ),
    ),
    () => externalRef,
  );

export interface KnownConnectorLinkOptions {
  readonly link: ConnectorResourceLink;
  readonly organizationId: string;
}

export const knownConnectorLink = Effect.fn("connectorResources.canonical.known")(function* ({
  link,
  organizationId,
}: KnownConnectorLinkOptions) {
  const target = yield* granolaDocumentLink(link);

  if (Option.isNone(parseGranolaDocumentRef(target.externalRef))) return target;

  const stored = yield* storedGranolaNote({ organizationId, url: target.url });

  return Option.match(stored, {
    onNone: () => target,
    onSome: ({ externalRef }) => ({ ...target, externalRef }),
  });
});

export interface CanonicalResolvedRefOptions {
  readonly externalRef: string;
  readonly organizationId: string;
  readonly snapshot: ConnectorResourceSnapshot;
}

export const canonicalResolvedRef = Effect.fn("connectorResources.canonical.resolvedRef")(
  function* ({ externalRef, organizationId, snapshot }: CanonicalResolvedRefOptions) {
    const canonical = canonicalConnectorRef(externalRef, Option.some(snapshot));

    if (canonical === externalRef) return externalRef;

    const stored = yield* storedGranolaNote({ organizationId, url: snapshot.url });

    return Option.match(stored, {
      onNone: () => canonical,
      onSome: (note) => note.externalRef,
    });
  },
);

interface ReferenceContextHostFields {
  readonly commentId: string | null;
  readonly hostKey: string;
  readonly postId: string | null;
}

const referenceContextHostIdentity = ({ commentId, hostKey, postId }: ReferenceContextHostFields) =>
  commentId ?? `${postId}:${hostKey}`;

export interface MigrateConnectorResourceOptions {
  readonly from: string;
  readonly organizationId: string;
  readonly to: string;
}

export const migrateConnectorResourceRef = Effect.fn("connectorResources.canonical.migrate")(
  function* ({ from, organizationId, to }: MigrateConnectorResourceOptions) {
    const db = yield* PrismaService;

    const occupied = yield* db.connectorResource.findUnique({
      where: { organizationId_externalRef: { organizationId, externalRef: to } },
      select: { id: true },
    });

    if (occupied === null) {
      yield* db.connectorResource.update({
        where: { organizationId_externalRef: { organizationId, externalRef: from } },
        data: { externalRef: to },
      });

      return;
    }

    const bindings = yield* db.postResource.findMany({
      where: { organizationId, externalRef: from },
      select: { id: true, postId: true },
    });
    const bound = yield* db.postResource.findMany({
      where: {
        organizationId,
        externalRef: to,
        postId: { in: Array.map(bindings, ({ postId }) => postId) },
      },
      select: { postId: true },
    });
    const boundPosts = Array.map(bound, ({ postId }) => postId);

    yield* db.postResource.updateMany({
      where: {
        id: {
          in: pipe(
            bindings,
            Array.filter(({ postId }) => !Array.contains(boundPosts, postId)),
            Array.map(({ id }) => id),
          ),
        },
      },
      data: { externalRef: to },
    });

    const contexts = yield* db.referenceContext.findMany({
      where: { organizationId, externalRef: from },
      select: { id: true, commentId: true, postId: true, hostKey: true },
    });
    const occupiedHosts = yield* db.referenceContext.findMany({
      where: {
        organizationId,
        externalRef: to,
        OR: [
          {
            commentId: {
              in: Array.dedupe(
                Array.filterMap(contexts, ({ commentId }) => Option.fromNullable(commentId)),
              ),
            },
          },
          {
            commentId: null,
            postId: {
              in: Array.dedupe(
                Array.filterMap(contexts, ({ postId }) => Option.fromNullable(postId)),
              ),
            },
          },
        ],
      },
      select: { commentId: true, postId: true, hostKey: true },
    });
    const occupiedHostKeys = Array.map(occupiedHosts, referenceContextHostIdentity);

    yield* db.referenceContext.updateMany({
      where: {
        id: {
          in: pipe(
            contexts,
            Array.filter(
              (context) => !Array.contains(occupiedHostKeys, referenceContextHostIdentity(context)),
            ),
            Array.map(({ id }) => id),
          ),
        },
      },
      data: { externalRef: to },
    });

    const occurrences = yield* db.referenceOccurrence.findMany({
      where: { organizationId, externalRef: from },
      select: { id: true, sourceKind: true, sourceId: true },
    });
    const occupiedSources = yield* db.referenceOccurrence.findMany({
      where: {
        organizationId,
        externalRef: to,
        sourceId: { in: Array.dedupe(Array.map(occurrences, ({ sourceId }) => sourceId)) },
      },
      select: { sourceKind: true, sourceId: true },
    });
    const occupiedSourceKeys = Array.map(
      occupiedSources,
      ({ sourceId, sourceKind }) => `${sourceKind}:${sourceId}`,
    );

    yield* db.referenceOccurrence.updateMany({
      where: {
        id: {
          in: pipe(
            occurrences,
            Array.filter(
              ({ sourceId, sourceKind }) =>
                !Array.contains(occupiedSourceKeys, `${sourceKind}:${sourceId}`),
            ),
            Array.map(({ id }) => id),
          ),
        },
      },
      data: { externalRef: to },
    });
    yield* db.teamMessageBoardPostDecisionResource.updateMany({
      where: { organizationId, resource: { organizationId, externalRef: from } },
      data: { connectorResourceId: occupied.id },
    });
    yield* db.connectorResource.delete({
      where: { organizationId_externalRef: { organizationId, externalRef: from } },
    });
  },
);
