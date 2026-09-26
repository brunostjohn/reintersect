import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import {
  connectorProviderOfRef,
  connectorResourceLabel,
  connectorResourceRefDetails,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const BACKFILL_PROVENANCE_RESOURCES_JOB = "backfill-provenance-resources";

const PROVENANCE_PAGE_SIZE = 500;

interface UnlinkedProvenanceRow {
  readonly externalRef: string | null;
  readonly externalUrl: string | null;
  readonly id: string;
}

const referenceOf = ({ externalRef, externalUrl }: UnlinkedProvenanceRow) =>
  Option.all({
    externalRef: Option.fromNullable(externalRef),
    url: Option.orElse(Option.fromNullable(externalUrl), () => Option.some("")),
    provider: Option.flatMap(Option.fromNullable(externalRef), connectorProviderOfRef),
  });

interface LinkReferenceOptions {
  readonly organizationId: string;
  readonly reference: {
    readonly externalRef: string;
    readonly provider: ConnectorResourceProviderValue;
    readonly url: string;
  };
}

const linkReference = Effect.fn("jobs.backfillProvenanceResources.reference")(function* ({
  organizationId,
  reference,
}: LinkReferenceOptions) {
  const db = yield* PrismaService;

  const { id } = yield* db.connectorResource.upsert({
    where: {
      organizationId_externalRef: { organizationId, externalRef: reference.externalRef },
    },
    create: {
      organizationId,
      provider: reference.provider,
      externalRef: reference.externalRef,
      url: reference.url,
      title: connectorResourceLabel(reference.externalRef),
      description: "",
      details: connectorResourceRefDetails(reference),
    },
    update: {},
    select: { id: true },
  });

  return yield* db.agentMemoryProvenance.updateMany({
    where: {
      sourceKind: "connector",
      connectorResourceId: null,
      externalRef: reference.externalRef,
      memory: { organizationId },
    },
    data: { connectorResourceId: id },
  });
});

export const BackfillProvenanceResources = createJob({
  id: BACKFILL_PROVENANCE_RESOURCES_JOB,
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("jobs.backfillProvenanceResources")(function* ({ organizationId }) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectorScheduling;

    const walked = yield* Effect.iterate(
      { cursor: Option.none<string>(), done: false, linked: 0, references: 0 },
      {
        while: ({ done }) => !done,
        body: (state) =>
          Effect.gen(function* () {
            const page = yield* db.agentMemoryProvenance.findMany({
              where: {
                sourceKind: "connector",
                connectorResourceId: null,
                externalRef: { not: null },
                memory: { organizationId },
                id: Option.match(state.cursor, {
                  onNone: () => undefined,
                  onSome: (gt) => ({ gt }),
                }),
              },
              select: { externalRef: true, externalUrl: true, id: true },
              orderBy: { id: "asc" },
              take: PROVENANCE_PAGE_SIZE,
            });
            const references = pipe(
              page,
              Array.filterMap(referenceOf),
              Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
            );
            const linked = yield* Effect.forEach(references, (reference) =>
              linkReference({ organizationId, reference }),
            );

            return {
              cursor: Array.last(page).pipe(
                Option.map(({ id }) => id),
                Option.orElse(() => state.cursor),
              ),
              done: page.length < PROVENANCE_PAGE_SIZE,
              linked: state.linked + Array.reduce(linked, 0, (total, { count }) => total + count),
              references: state.references + references.length,
            };
          }),
      },
    );

    yield* Effect.annotateCurrentSpan({
      organizationId,
      linked: walked.linked,
      references: walked.references,
    });

    if (walked.references === 0) return;

    yield* Effect.logInfo("Linked the connector provenance of a workspace", {
      linked: walked.linked,
      organizationId,
      references: walked.references,
    });
    yield* scheduling.scheduleConnectorResourceResolve({ organizationId });
  }),
});
