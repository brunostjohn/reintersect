import type { GranolaError, GranolaNote } from "#services/granola/index";
import type {
  LoadGranolaNoteOptions,
  ReadGranolaMaterialOptions,
  ResolvedGranolaReference,
  ResolveGranolaReferenceOptions,
} from "./types";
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
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { knownGranolaTarget } from "#services/connectorResources/canonical";
import { GranolaClient } from "#services/granola/index";
import { openIntegrationSecrets } from "#services/integrations/secrets";
import { granolaNoteReferenceDetails } from "#services/workspaceIntegrations/adapters/granola/note";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { granolaNoteMaterial } from "./material";

const RATE_LIMIT_FALLBACK_MS = 30_000;

const INTERACTIVE_BUDGET: Duration.DurationInput = "10 seconds";

const MATERIAL_BUDGET: Duration.DurationInput = "30 seconds";

const NOTE_MISSING = "This Granola note is no longer available";

const GRANOLA_RECONNECT_MESSAGE = "The Granola connection needs to be reconnected in Settings";

const GRANOLA_OWNER_NAME_LIMIT = 256;

const ownerName = (note: GranolaNote) =>
  note.owner.name?.slice(0, GRANOLA_OWNER_NAME_LIMIT) ?? null;

const granolaReferenceFailure = (error: GranolaError, now: number) =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      GranolaBadRequestError: () =>
        new ExternalReferenceInvalidTarget({ message: "Invalid Granola reference" }),
      GranolaUnauthorizedError: () =>
        new ExternalReferenceDisconnected({ message: GRANOLA_RECONNECT_MESSAGE }),
      GranolaForbiddenError: () =>
        new ExternalReferenceDisconnected({ message: GRANOLA_RECONNECT_MESSAGE }),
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
    const secrets = yield* AppSecretsEncryption;

    const loadNoteWithin = Effect.fn("GranolaReferences.loadNoteWithin")(function* ({
      orgId,
      target,
      withTranscript,
    }: LoadGranolaNoteOptions) {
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

      if (
        integration.status !== "Active" ||
        integration.refreshFailedAt !== null ||
        !auth ||
        auth.revokedAt
      )
        return yield* new ExternalReferenceDisconnected({ message: GRANOLA_RECONNECT_MESSAGE });

      const known = yield* knownGranolaTarget({ organizationId: orgId, target: validated }).pipe(
        Effect.provideService(PrismaService, db),
        Effect.orElseSucceed(() => validated),
      );
      const { accessToken } = yield* openIntegrationSecrets(
        { tier: "workspace", ownerId: orgId, provider: "Granola" },
        { accessToken: auth.accessToken },
      ).pipe(Effect.provideService(AppSecretsEncryption, secrets));
      const apiKey = Redacted.make(accessToken);
      const failure = (error: GranolaError) => granolaReferenceFailure(error, now);
      const documentId =
        known.kind === "share"
          ? yield* granola.resolveShareToken(known.identifier).pipe(Effect.mapError(failure))
          : Option.some(known.identifier);

      if (Option.isNone(documentId))
        return yield* new ExternalReferenceNotFound({ message: NOTE_MISSING });

      if (known.kind === "note" && isGranolaNoteIdentifier(documentId.value)) {
        return yield* granola
          .getNote({ apiKey, noteId: documentId.value, withTranscript })
          .pipe(Effect.mapError(failure));
      }

      const found = yield* granola
        .findNoteByDocumentId({ apiKey, documentId: documentId.value })
        .pipe(Effect.mapError(failure));

      if (Option.isNone(found))
        return yield* new ExternalReferenceNotFound({ message: NOTE_MISSING });
      if (!withTranscript) {
        return { note: found.value, transcript: found.value.transcript ?? [] };
      }

      return yield* granola
        .getNote({ apiKey, noteId: found.value.id })
        .pipe(Effect.mapError(failure));
    });

    const timedOut = () =>
      Effect.fail(new ExternalReferenceUnavailable({ message: "Granola request timed out" }));

    return {
      resolve: Effect.fn("GranolaReferences.resolve")(function* (
        options: ResolveGranolaReferenceOptions,
      ) {
        const { note, transcript } = yield* loadNoteWithin({
          ...options,
          withTranscript: false,
        }).pipe(
          Effect.timeout(options.budget ?? INTERACTIVE_BUDGET),
          Effect.catchTag("TimeoutException", timedOut),
        );

        return noteReference({ ...note, transcript });
      }),
      readNoteMaterial: Effect.fn("GranolaReferences.readNoteMaterial")(function* (
        options: ReadGranolaMaterialOptions,
      ) {
        const loaded = yield* loadNoteWithin({ ...options, withTranscript: true }).pipe(
          Effect.timeout(MATERIAL_BUDGET),
          Effect.catchTag("TimeoutException", timedOut),
        );

        return granolaNoteMaterial(loaded);
      }),
    };
  }),
}) {}
