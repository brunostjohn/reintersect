import type { GranolaError, GranolaNote } from "#services/granola/index";
import type { ResolvedGranolaReference, ResolveGranolaReferenceOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, type Duration, Effect, Match, Option, Redacted, Schema } from "effect";
import {
  GranolaReferenceTarget,
  granolaShareUrl,
  isGranolaNoteIdentifier,
} from "#schema/externalReferences/granola";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { GranolaClient } from "#services/granola/index";
import { granolaNoteReferenceDetails } from "#services/workspaceIntegrations/adapters/granola/note";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";

const RATE_LIMIT_FALLBACK_MS = 30_000;

const INTERACTIVE_BUDGET: Duration.DurationInput = "10 seconds";

const NOTE_MISSING = "This Granola note is no longer available";

const GRANOLA_OWNER_NAME_LIMIT = 256;

const ownerName = (note: GranolaNote) =>
  note.owner.name?.slice(0, GRANOLA_OWNER_NAME_LIMIT) ?? null;

const granolaReferenceFailure = (error: GranolaError, now: number) =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      GranolaBadRequestError: () =>
        new ExternalReferenceInvalidTarget({ message: "Invalid Granola reference" }),
      GranolaUnauthorizedError: () =>
        new ExternalReferenceDisconnected({ message: "Reconnect Granola to this workspace" }),
      GranolaForbiddenError: () =>
        new ExternalReferenceDisconnected({ message: "Reconnect Granola to this workspace" }),
      GranolaNotFoundError: () => new ExternalReferenceNotFound({ message: NOTE_MISSING }),
      GranolaRateLimitedError: () =>
        new ExternalReferenceRateLimited({
          message: "Granola is rate limiting this workspace",
          retryAt: now + RATE_LIMIT_FALLBACK_MS,
        }),
      GranolaUnavailableError: () =>
        new ExternalReferenceUnavailable({ message: "Unable to reach Granola" }),
      GranolaInvalidResponseError: () =>
        new ExternalReferenceUnavailable({ message: "Unable to read Granola response" }),
    }),
  );

const noteReference = (note: GranolaNote): ResolvedGranolaReference => ({
  details: { ...granolaNoteReferenceDetails(note), ownerName: ownerName(note) },
  target: {
    provider: "granola",
    kind: "note",
    identifier: note.id,
    url: granolaShareUrl(note.id),
  },
});

export class GranolaReferences extends Effect.Service<GranolaReferences>()("GranolaReferences", {
  effect: Effect.gen(function* () {
    const db = yield* PrismaService;
    const granola = yield* GranolaClient;
    const integrations = yield* WorkspaceIntegrations;

    const resolveWithin = Effect.fn("GranolaReferences.resolveWithin")(function* ({
      orgId,
      target,
    }: ResolveGranolaReferenceOptions) {
      const validated = yield* Schema.decodeUnknown(GranolaReferenceTarget)(target).pipe(
        Effect.catchTag("ParseError", () =>
          Effect.fail(new ExternalReferenceInvalidTarget({ message: "Invalid Granola reference" })),
        ),
      );

      yield* integrations.ensureFreshForOrg({ orgId, providers: ["Granola"] });

      const integration = yield* db.workspaceIntegration
        .findUnique({
          where: { organizationId_provider: { organizationId: orgId, provider: "Granola" } },
          include: { granolaProviderSpecifics: true },
        })
        .pipe(
          Effect.mapError(
            () =>
              new ExternalReferenceUnavailable({
                message: "Unable to read workspace connection",
              }),
          ),
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new ExternalReferenceDisconnected({
                message: "Connect Granola to this workspace",
              }),
            ),
          ),
        );
      const auth = integration.granolaProviderSpecifics;
      const now = yield* Clock.currentTimeMillis;

      if (integration.status !== "Active" || !auth || auth.revokedAt)
        return yield* new ExternalReferenceDisconnected({
          message: "Reconnect Granola to this workspace",
        });

      const apiKey = Redacted.make(auth.accessToken);
      const failure = (error: GranolaError) => granolaReferenceFailure(error, now);
      const documentId =
        validated.kind === "share"
          ? yield* granola.resolveShareToken(validated.identifier).pipe(Effect.mapError(failure))
          : Option.some(validated.identifier);

      if (Option.isNone(documentId))
        return yield* new ExternalReferenceNotFound({ message: NOTE_MISSING });

      if (validated.kind === "note" && isGranolaNoteIdentifier(documentId.value)) {
        const read = yield* granola
          .getNote({ apiKey, noteId: documentId.value })
          .pipe(Effect.mapError(failure));

        return noteReference({ ...read.note, transcript: read.transcript });
      }

      const found = yield* granola
        .findNoteByDocumentId({ apiKey, documentId: documentId.value })
        .pipe(Effect.mapError(failure));

      if (Option.isNone(found))
        return yield* new ExternalReferenceNotFound({ message: NOTE_MISSING });

      return noteReference(found.value);
    });

    return {
      resolve: Effect.fn("GranolaReferences.resolve")(function* (
        options: ResolveGranolaReferenceOptions,
      ) {
        return yield* resolveWithin(options).pipe(
          Effect.timeout(options.budget ?? INTERACTIVE_BUDGET),
          Effect.catchTag("TimeoutException", () =>
            Effect.fail(new ExternalReferenceUnavailable({ message: "Granola request timed out" })),
          ),
        );
      }),
    };
  }),
}) {}
