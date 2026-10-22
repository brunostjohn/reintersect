import type { Prisma } from "@reintersect/database";
import type { GranolaNotePointer } from "@reintersect/effect/schema";
import type { GranolaNoteSummary } from "@reintersect/effect/services";
import { IntegrationProvider, PrismaService } from "@reintersect/database";
import { granolaNoteRef } from "@reintersect/effect/schema";
import {
  GRANOLA_POLL_INTERVAL,
  GranolaClient,
  openIntegrationSecrets,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Order, Redacted } from "effect";
import { JOB_ID, PollGranolaNotesDefinition } from "#jobDefinitions/pollGranolaNotes";
import { implementJob } from "#lib/jobs/index";
import { recordConnectorAuthFailure } from "#memory/connectorAuthHealth";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";

const GRANOLA_POLL_PAGE_LIMIT = 5;

const GRANOLA_POLL_CONCURRENCY = 4;

const DUE_INTEGRATION_SELECT = {
  granolaProviderSpecifics: { select: { accessToken: true, pollCursorAt: true } },
  id: true,
  organizationId: true,
} as const;

const granolaNotePointer = (note: GranolaNoteSummary): GranolaNotePointer => ({
  _tag: "granolaNotePointer",
  externalRef: granolaNoteRef(note.id),
  eventId: `poll:${note.updated_at}`,
  noteId: note.id,
  eventType: "note.edited",
});

interface ReadPolledNotesOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly updatedAfter: string;
}

const readPolledNotes = Effect.fn("memory.pollGranolaNotes.read")(function* ({
  apiKey,
  updatedAfter,
}: ReadPolledNotesOptions) {
  const granola = yield* GranolaClient;

  return yield* Effect.iterate(
    { cursor: Option.none<string>(), notes: Array.empty<GranolaNoteSummary>(), pages: 0 },
    {
      while: (state) =>
        state.pages === 0 || (Option.isSome(state.cursor) && state.pages < GRANOLA_POLL_PAGE_LIMIT),
      body: (state) =>
        granola
          .listNotes({
            apiKey,
            cursor: Option.getOrUndefined(state.cursor),
            updatedAfter,
          })
          .pipe(
            Effect.map((page) => ({
              cursor: page.hasMore ? Option.fromNullable(page.cursor) : Option.none<string>(),
              notes: Array.appendAll(state.notes, page.notes),
              pages: state.pages + 1,
            })),
          ),
    },
  ).pipe(Effect.map((state) => state.notes));
});

interface PollGranolaIntegrationOptions {
  readonly integration: Prisma.WorkspaceIntegrationGetPayload<{
    select: typeof DUE_INTEGRATION_SELECT;
  }>;
  readonly now: number;
}

const pollGranolaIntegration = Effect.fn("memory.pollGranolaNotes.integration")(function* ({
  integration,
  now,
}: PollGranolaIntegrationOptions) {
  const connector = yield* ConnectorScheduling;
  const db = yield* PrismaService;

  const { organizationId } = integration;
  const specifics = Option.fromNullable(integration.granolaProviderSpecifics);

  if (Option.isNone(specifics)) return;

  const extrasOn = yield* memoryExtrasOn({ job: JOB_ID, organizationId });

  if (!extrasOn) return;

  const since = Option.getOrElse(
    Option.fromNullable(specifics.value.pollCursorAt),
    () => new Date(now - Duration.toMillis(GRANOLA_POLL_INTERVAL)),
  );
  const { accessToken } = yield* openIntegrationSecrets(
    { tier: "workspace", ownerId: organizationId, provider: "Granola" },
    { accessToken: specifics.value.accessToken },
  );
  const refused = recordConnectorAuthFailure({ organizationId, provider: "Granola" }).pipe(
    Effect.andThen(
      Effect.logWarning("Stopped polling a Granola workspace that refused its key", {
        integrationId: integration.id,
        organizationId,
      }),
    ),
    Effect.as(Array.empty<GranolaNoteSummary>()),
  );
  const notes = yield* readPolledNotes({
    apiKey: Redacted.make(accessToken),
    updatedAfter: since.toISOString(),
  }).pipe(
    Effect.catchTags({
      GranolaUnauthorizedError: () => refused,
      GranolaForbiddenError: () => refused,
    }),
  );

  if (!Array.isNonEmptyReadonlyArray(notes)) return;

  yield* Effect.forEach(
    notes,
    (note) =>
      connector.scheduleConnectorMemory({ event: granolaNotePointer(note), organizationId }),
    { discard: true },
  );

  const newest = Array.max(
    Array.map(notes, (note) => new Date(note.updated_at)),
    Order.Date,
  );

  yield* db.workspaceIntegration.update({
    where: { id: integration.id },
    data: { granolaProviderSpecifics: { update: { pollCursorAt: newest } } },
  });
});

export const PollGranolaNotes = implementJob(PollGranolaNotesDefinition, {
  run: Effect.fn("jobs.pollGranolaNotes")(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const due = yield* db.workspaceIntegration.findMany({
      where: {
        provider: IntegrationProvider.Granola,
        status: "Active",
        refreshFailedAt: null,
        granolaProviderSpecifics: { is: { webhookId: null } },
      },
      select: DUE_INTEGRATION_SELECT,
    });

    yield* Effect.annotateCurrentSpan({ "granola.poll.due": due.length });

    yield* Effect.forEach(
      due,
      (integration) =>
        pollGranolaIntegration({ integration, now }).pipe(
          logAndIgnoreFailure({
            label: "Could not poll the Granola notes of a workspace",
            context: {
              integrationId: integration.id,
              organizationId: integration.organizationId,
            },
          }),
        ),
      { concurrency: GRANOLA_POLL_CONCURRENCY, discard: true },
    );
  }),
});
