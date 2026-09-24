import type { ConnectorMemoryEvent, GranolaNotePointer } from "@reintersect/effect/schema";
import {
  GranolaClient,
  granolaAdapterError,
  mapGranolaNote,
  readWorkspaceIntegration,
} from "@reintersect/effect/services";
import { Effect, Option, pipe, Redacted } from "effect";

export interface HydrateGranolaPointerOptions {
  readonly organizationId: string;
  readonly pointer: GranolaNotePointer;
}

export const hydrateGranolaPointer = Effect.fn("memory.granolaNote.hydrate")(function* ({
  organizationId,
  pointer,
}: HydrateGranolaPointerOptions) {
  const granola = yield* GranolaClient;

  const integration = yield* readWorkspaceIntegration({
    orgId: organizationId,
    provider: "Granola",
  });
  const apiKey = pipe(
    integration,
    Option.filter(({ status }) => status === "Active"),
    Option.flatMapNullable((row) => row.granolaProviderSpecifics?.accessToken),
    Option.map(Redacted.make),
  );

  if (Option.isNone(apiKey)) {
    yield* Effect.logWarning("Skipped a Granola note without an active integration", {
      noteId: pointer.noteId,
      organizationId,
    });

    return Option.none<ConnectorMemoryEvent>();
  }

  return yield* granola.getNote({ apiKey: apiKey.value, noteId: pointer.noteId }).pipe(
    Effect.mapError(granolaAdapterError),
    Effect.map(({ note, transcript }) =>
      Option.some<ConnectorMemoryEvent>(
        mapGranolaNote({
          note,
          transcript,
          eventId: pointer.eventId,
          eventType: pointer.eventType,
        }),
      ),
    ),
    Effect.catchTag("IntegrationAdapterError", (error) =>
      Effect.logWarning("Granola did not answer with the note behind this event", {
        cause: error.cause._tag,
        noteId: pointer.noteId,
        organizationId,
      }).pipe(Effect.as(Option.none<ConnectorMemoryEvent>())),
    ),
  );
});
