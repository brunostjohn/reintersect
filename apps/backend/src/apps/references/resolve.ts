import type {
  CurrentAuthLike,
  IntegrationReferenceUrlOutcome,
  IntegrationReferenceWithheldAccess,
  ReferenceMatch,
  ResolvedIntegrationReference,
} from "@reintersect/effect/services";
import type {
  IntegrationReferenceResolveSource,
  IntegrationReferenceUrlResult,
  PreviewIntegrationReferencesPayload,
  ResolveIntegrationReferencesPayload,
} from "./schemas";
import { PrismaService } from "@reintersect/database";
import { integrationRef } from "@reintersect/effect/schema";
import { AppReferences, recordIntegrationMemberAccess } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option } from "effect";
import { dbFailure, requireAppsAccess } from "#apps/registry/access";
import { captureIntegrationReferenceResolved } from "./analytics";
import { persistReferenceSnapshot, recordReferenceAccess } from "./persist";
import { circleTakesAppReferences } from "./placement";

interface RecordOutcomeOptions {
  readonly auth: CurrentAuthLike;
  readonly source: IntegrationReferenceResolveSource;
}

interface PersistResolvedOptions extends RecordOutcomeOptions {
  readonly reference: ResolvedIntegrationReference;
}

const persistResolved = Effect.fn("appReferences.persistResolved")(function* ({
  auth,
  source,
  reference: { details, hasBlock, installKind, target },
}: PersistResolvedOptions) {
  const scope = { appId: target.appId, kind: target.kind };

  const now = new Date(yield* Clock.currentTimeMillis);
  const written = yield* persistReferenceSnapshot({
    organizationId: auth.org.id,
    details,
    target,
    now,
  }).pipe(
    Effect.tapError((cause) =>
      Effect.logWarning("Could not persist a resolved app reference", { cause, ...scope }),
    ),
    Effect.option,
  );

  yield* Effect.transposeMapOption(written, ({ externalRef }) =>
    recordReferenceAccess({
      organizationId: auth.org.id,
      memberId: auth.member.id,
      details,
      externalRef,
      now,
    }),
  );

  yield* captureIntegrationReferenceResolved({
    auth,
    ...scope,
    access: details.access,
    hasBlock,
    installKind,
    source,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not capture integration_reference_resolved",
      context: scope,
    }),
    Effect.when(() => Option.isSome(written)),
  );
});

interface RecordWithheldAccessOptions {
  readonly auth: CurrentAuthLike;
  readonly url: string;
  readonly match: ReferenceMatch;
  readonly access: IntegrationReferenceWithheldAccess;
}

const recordWithheldAccess = Effect.fn("appReferences.recordWithheldAccess")(function* ({
  auth,
  url,
  match: { entry },
  access,
}: RecordWithheldAccessOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const stored = yield* db.connectorResource.findMany({
    where: {
      organizationId: auth.org.id,
      provider: "Integration",
      url,
      externalRef: { startsWith: integrationRef(`${entry.appId}:${entry.kind}:`) },
    },
    select: { externalRef: true },
  });

  yield* Effect.forEach(
    stored,
    ({ externalRef }) =>
      recordIntegrationMemberAccess({
        organizationId: auth.org.id,
        externalRef,
        memberId: auth.member.id,
        access,
        now,
      }),
    { discard: true },
  );
});

const urlResultOf = Match.type<IntegrationReferenceUrlOutcome>().pipe(
  Match.tagsExhaustive({
    Unmatched: ({ url }): IntegrationReferenceUrlResult => ({ _tag: "Unmatched", url }),
    Failed: ({ url, match: { entry } }): IntegrationReferenceUrlResult => ({
      _tag: "Failed",
      url,
      appId: entry.appId,
      kind: entry.kind,
    }),
    Withheld: ({ url, match: { entry }, access }): IntegrationReferenceUrlResult => ({
      _tag: "Withheld",
      url,
      appId: entry.appId,
      kind: entry.kind,
      access,
    }),
    Resolved: ({ url, reference }): IntegrationReferenceUrlResult => ({
      _tag: "Resolved",
      url,
      details: reference.details,
    }),
  }),
);

const recordOutcome = ({ auth, source }: RecordOutcomeOptions) =>
  Match.type<IntegrationReferenceUrlOutcome>().pipe(
    Match.tagsExhaustive({
      Unmatched: () => Effect.void,
      Failed: ({ match: { entry }, reason }) =>
        Effect.logWarning("An app could not resolve a pasted link", {
          appId: entry.appId,
          kind: entry.kind,
          reason,
        }),
      Withheld: ({ url, match, access }) =>
        recordWithheldAccess({ auth, url, match, access }).pipe(
          logAndIgnoreFailure({
            label: "Could not record a member's withheld access to an app reference",
            context: { appId: match.entry.appId, kind: match.entry.kind },
          }),
          Effect.zipRight(
            captureIntegrationReferenceResolved({
              auth,
              appId: match.entry.appId,
              kind: match.entry.kind,
              access,
              hasBlock: false,
              installKind: match.entry.installKind,
              source,
            }).pipe(
              logAndIgnoreFailure({
                label: "Could not capture integration_reference_resolved",
                context: { appId: match.entry.appId, kind: match.entry.kind },
              }),
            ),
          ),
        ),
      Resolved: ({ reference }) => persistResolved({ auth, source, reference }),
    }),
  );

const unmatchedOutcomes = (urls: ReadonlyArray<string>) =>
  Array.map(
    Array.dedupe(urls),
    (url): IntegrationReferenceUrlOutcome => ({ _tag: "Unmatched", url }),
  );

const resolveUrlOutcomes = Effect.fn("appReferences.resolveUrlOutcomes")(function* ({
  urls,
  circleId,
}: typeof PreviewIntegrationReferencesPayload.Type) {
  const references = yield* AppReferences;

  const current = yield* requireAppsAccess;
  const outcomes = yield* Effect.if(
    circleTakesAppReferences({ organizationId: current.org.id, circleId }),
    {
      onTrue: () =>
        references
          .resolveUrls({ organizationId: current.org.id, memberId: current.member.id, urls })
          .pipe(Effect.mapError(dbFailure("Failed to read the installed apps"))),
      onFalse: () => Effect.succeed(unmatchedOutcomes(urls)),
    },
  );

  return { current, outcomes };
});

export const resolveIntegrationReferences = Effect.fn("appReferences.resolveIntegrationReferences")(
  function* (payload: typeof ResolveIntegrationReferencesPayload.Type) {
    const { current, outcomes } = yield* resolveUrlOutcomes(payload);
    const record = recordOutcome({ auth: current, source: payload.source });

    return yield* Effect.forEach(outcomes, (outcome) =>
      Effect.as(record(outcome), urlResultOf(outcome)),
    );
  },
);

export const previewIntegrationReferences = Effect.fn("appReferences.previewIntegrationReferences")(
  function* (urls: ReadonlyArray<string>) {
    const { outcomes } = yield* resolveUrlOutcomes({ urls });

    return Array.map(outcomes, urlResultOf);
  },
);
