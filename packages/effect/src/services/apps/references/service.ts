import type { ReintersectAppReferenceResolutionSchema } from "@reintersect/api/apps";
import type { AppDeliveryFailureCode } from "#services/apps/delivery/errors";
import type { ResolvedExternalReference } from "#services/connectorResources/resolution";
import type {
  AppGrantedReferenceResolution,
  IntegrationReferenceUrlOutcome,
  LoadReferenceInstallsOptions,
  ReferenceKindScope,
  ReferenceMatch,
  ReferencePatternEntry,
  RenderedReferenceBlock,
  ResolvedIntegrationReference,
  ResolveIntegrationReferenceTargetOptions,
  ResolveIntegrationReferenceUrlsOptions,
  SearchIntegrationReferencesOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, HashMap, Match, Option, pipe, Record, Schema } from "effect";
import {
  ExternalReferenceInvalidTarget,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import {
  AppInteractiveDeliveryError,
  appDeliveryFailureCode,
} from "#services/apps/delivery/errors";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import { IntegrationReferenceBlocks, projectReferenceBlock } from "./blocks";
import {
  IntegrationReferenceAppNotInstalledError,
  IntegrationReferenceKindNotSearchableError,
  IntegrationReferenceSearchUnavailableError,
} from "./errors";
import { loadReferenceInstalls } from "./installs";
import { claimedUrl, entriesOfKind, matchReferenceUrl, referencePatternIndex } from "./matcher";
import { grantedReferenceDetails, targetOfDetails, withheldReferenceDetails } from "./resolution";

const RESOLVE_BATCH_SIZE = 20;

const RESOLVE_CONCURRENCY = 4;

const RESPONSE_INVALID: AppDeliveryFailureCode = "response_invalid";

const unresolved = () =>
  new ExternalReferenceUnavailable({
    message: "The app that owns this reference couldn't resolve it right now",
  });

type ReferenceResolution = typeof ReintersectAppReferenceResolutionSchema.Type;

type BatchAnswer = readonly [
  ReferenceMatch,
  Either.Either<ReferenceResolution, AppDeliveryFailureCode>,
];

interface GrantedReferenceOptions {
  readonly index: ReadonlyArray<ReferencePatternEntry>;
  readonly match: ReferenceMatch;
  readonly resolution: AppGrantedReferenceResolution;
}

const actorOf = (memberId: string | undefined) =>
  memberId === undefined ? {} : { actorMemberId: memberId };

const memberOf = (memberId: string | undefined) => (memberId === undefined ? {} : { memberId });

export class AppReferences extends Effect.Service<AppReferences>()(
  "@reintersect/effect/AppReferences",
  {
    dependencies: [AppInteractiveDeliveries.Default],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const deliveries = yield* AppInteractiveDeliveries;
      const blocks = yield* IntegrationReferenceBlocks;

      const loadIndex = (options: LoadReferenceInstallsOptions) =>
        loadReferenceInstalls(options).pipe(
          Effect.map(referencePatternIndex),
          Effect.provideService(PrismaService, db),
        );

      const resolveBatch = Effect.fn("AppReferences.resolveBatch")(function* (
        memberId: string | undefined,
        matches: Array.NonEmptyReadonlyArray<ReferenceMatch>,
      ) {
        const answered: Either.Either<
          ReadonlyArray<ReferenceResolution>,
          AppDeliveryFailureCode
        > = yield* deliveries
          .referenceResolve({
            installId: Array.headNonEmpty(matches).entry.installId,
            ...actorOf(memberId),
            data: {
              items: Array.map(matches, ({ entry, params, url }) => ({
                kind: entry.kind,
                patternId: entry.patternId,
                params,
                url,
              })),
            },
          })
          .pipe(
            Effect.map(({ result }) => Either.right(result.items)),
            Effect.catchIf(Schema.is(AppInteractiveDeliveryError), (error) =>
              Effect.succeed(Either.left(appDeliveryFailureCode(error))),
            ),
          );

        return Array.map(
          matches,
          (match, position): BatchAnswer => [
            match,
            Either.flatMap(answered, (items) =>
              Either.fromOption(Array.get(items, position), () => RESPONSE_INVALID),
            ),
          ],
        );
      });

      const projectBlock = (rendered: RenderedReferenceBlock, scope: ReferenceKindScope) =>
        projectReferenceBlock(rendered, scope).pipe(
          Effect.provideService(IntegrationReferenceBlocks, blocks),
        );

      const grantedReference = Effect.fn("AppReferences.grantedReference")(function* ({
        index,
        match,
        resolution,
      }: GrantedReferenceOptions) {
        const block = yield* Option.match(Option.fromNullable(resolution.block), {
          onNone: () => Effect.succeedNone,
          onSome: (rendered) => projectBlock(rendered, match.entry),
        });

        const details = grantedReferenceDetails({
          appId: match.entry.appId,
          kind: match.entry.kind,
          url: claimedUrl({
            entries: entriesOfKind(index, match.entry),
            fallback: match.url,
            url: resolution.url,
          }),
          resolution,
          block,
        });

        return {
          details,
          target: targetOfDetails(details),
          installKind: match.entry.installKind,
          hasBlock: Option.isSome(block),
        } satisfies ResolvedIntegrationReference;
      });

      const urlOutcome = (
        index: ReadonlyArray<ReferencePatternEntry>,
        [match, answer]: BatchAnswer,
      ) =>
        Either.match(answer, {
          onLeft: (reason) =>
            Effect.succeed<IntegrationReferenceUrlOutcome>({
              _tag: "Failed",
              url: match.url,
              match,
              reason,
            }),
          onRight: (resolution) =>
            Match.value(resolution).pipe(
              Match.when({ access: "granted" }, (granted) =>
                Effect.map(
                  grantedReference({ index, match, resolution: granted }),
                  (reference): IntegrationReferenceUrlOutcome => ({
                    _tag: "Resolved",
                    url: match.url,
                    reference,
                  }),
                ),
              ),
              Match.when({ access: "unavailable" }, () =>
                Effect.succeed<IntegrationReferenceUrlOutcome>({
                  _tag: "Failed",
                  url: match.url,
                  match,
                  reason: "unavailable",
                }),
              ),
              Match.orElse(({ access }) =>
                Effect.succeed<IntegrationReferenceUrlOutcome>({
                  _tag: "Withheld",
                  url: match.url,
                  match,
                  access,
                }),
              ),
            ),
        });

      return {
        resolveUrls: Effect.fn("AppReferences.resolveUrls")(function* ({
          organizationId,
          memberId,
          urls,
        }: ResolveIntegrationReferenceUrlsOptions) {
          const index = yield* loadIndex({ organizationId, ...memberOf(memberId) });

          const requested = Array.dedupe(urls);
          const matches = Array.filterMap(requested, (url) => matchReferenceUrl(index, url));
          const batches = pipe(
            Array.groupBy(matches, ({ entry }) => entry.installId),
            Record.values,
            Array.flatMap(Array.chunksOf(RESOLVE_BATCH_SIZE)),
          );
          const answers = yield* Effect.forEach(batches, (batch) => resolveBatch(memberId, batch), {
            concurrency: RESOLVE_CONCURRENCY,
          });
          const outcomes = yield* Effect.forEach(Array.flatten(answers), (answer) =>
            urlOutcome(index, answer),
          );
          const byUrl = HashMap.fromIterable(
            Array.map(outcomes, (outcome) => [outcome.url, outcome] as const),
          );

          yield* Effect.annotateCurrentSpan({
            "app_references.urls": requested.length,
            "app_references.matched": matches.length,
          });

          return Array.map(requested, (url) =>
            Option.getOrElse(
              HashMap.get(byUrl, url),
              (): IntegrationReferenceUrlOutcome => ({ _tag: "Unmatched", url }),
            ),
          );
        }),
        resolveTarget: Effect.fn("AppReferences.resolveTarget")(
          function* ({
            organizationId,
            memberId,
            target,
          }: ResolveIntegrationReferenceTargetOptions) {
            const index = yield* loadIndex({
              organizationId,
              appId: target.appId,
              ...memberOf(memberId),
            });

            const match = yield* Option.match(
              matchReferenceUrl(entriesOfKind(index, target), target.url),
              {
                onNone: () =>
                  Effect.fail(
                    new ExternalReferenceInvalidTarget({
                      message: "The app that owns this reference no longer recognizes its link",
                    }),
                  ),
                onSome: Effect.succeed,
              },
            );
            const [, answer] = Array.headNonEmpty(yield* resolveBatch(memberId, Array.of(match)));
            const resolution = yield* Either.match(answer, {
              onLeft: () => Effect.fail(unresolved()),
              onRight: Effect.succeed,
            });

            return yield* Match.value(resolution).pipe(
              Match.when({ access: "granted" }, (granted) =>
                Effect.if(granted.externalId === target.externalId, {
                  onTrue: () =>
                    Effect.map(
                      grantedReference({ index, match, resolution: granted }),
                      ({ details, target: resolved }): ResolvedExternalReference => ({
                        details,
                        target: resolved,
                      }),
                    ),
                  onFalse: () =>
                    Effect.logWarning("An app answered a reference refresh for another item", {
                      appId: target.appId,
                      kind: target.kind,
                    }).pipe(Effect.zipRight(Effect.fail(unresolved()))),
                }),
              ),
              Match.when({ access: "unavailable" }, () => Effect.fail(unresolved())),
              Match.orElse(({ access }) =>
                Effect.succeed<ResolvedExternalReference>({
                  details: withheldReferenceDetails({ target, access }),
                  target,
                }),
              ),
            );
          },
          Effect.catchTag("PrismaConnectionError", () =>
            Effect.fail(
              new ExternalReferenceUnavailable({
                message: "Unable to read the app that owns this reference",
              }),
            ),
          ),
        ),
        search: Effect.fn("AppReferences.search")(function* ({
          organizationId,
          memberId,
          appId,
          kind,
          query,
          limit,
        }: SearchIntegrationReferencesOptions) {
          const installs = yield* loadReferenceInstalls({ organizationId, memberId, appId }).pipe(
            Effect.provideService(PrismaService, db),
          );

          const install = yield* Option.match(Array.head(installs), {
            onNone: () => Effect.fail(new IntegrationReferenceAppNotInstalledError({ appId })),
            onSome: Effect.succeed,
          });
          const searchable = Array.some(
            install.references,
            (reference) => reference.kind === kind && reference.searchable,
          );

          if (!searchable)
            return yield* new IntegrationReferenceKindNotSearchableError({ appId, kind });

          const index = entriesOfKind(referencePatternIndex([install]), { appId, kind });
          const reply = yield* deliveries
            .referenceSearch({
              installId: install.installId,
              actorMemberId: memberId,
              data: { kind, query, limit },
            })
            .pipe(
              Effect.catchIf(Schema.is(AppInteractiveDeliveryError), (error) =>
                Effect.fail(
                  new IntegrationReferenceSearchUnavailableError({
                    appId,
                    reason: appDeliveryFailureCode(error),
                  }),
                ),
              ),
            );

          return Array.filter(reply.result.items, ({ url }) =>
            Option.isSome(matchReferenceUrl(index, url)),
          );
        }),
      };
    }),
  },
) {}
