import type { PrismaService } from "@reintersect/database";
import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { StoryEditSink } from "#collab/owner/editSink";
import type { OwnedStory, OwnedStoryExit } from "#collab/owner/types";
import { LENS_VERSION } from "@reintersect/story-doc";
import {
  Deferred,
  Effect,
  Either,
  Exit,
  FiberSet,
  HashMap,
  HashSet,
  Match,
  Option,
  Ref,
  Scope,
} from "effect";
import { deliverStoryAccessChange } from "#collab/auth/publish";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { StoryCollabSchema } from "#collab/owner/schema";
import { makeOwnedStory } from "#collab/owner/story";
import { markStoryAbsorbed } from "#collab/ownership/absorbed";
import { publishStoryOwnerEvent } from "#collab/ownership/events";
import { acquireFence, ensureStoryDoc } from "#collab/ownership/fence";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { StoryNotFoundError, StoryNotOwnerError, StoryOwnerUnavailableError } from "#collab/types";

const DRAIN_CONCURRENCY = 8;

type OwnedStoryServices =
  | PrismaService
  | RedisClientService
  | StoryEditSink
  | StoryRoomHost
  | StoryLease
  | StoryPresence
  | StoryCollabSchema
  | ReplicaIdentity;

export type StoryAcquireFailure =
  | StoryNotFoundError
  | StoryNotOwnerError
  | StoryOwnerUnavailableError;

interface OwnedEntry {
  readonly story: OwnedStory;
  readonly scope: Scope.CloseableScope;
}

const acquireFailure = (storyId: string, error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.when(
      (each): each is StoryNotFoundError => each._tag === "StoryNotFoundError",
      (each) => Effect.fail(each),
    ),
    Match.when(
      (each): each is StoryNotOwnerError | StoryOwnerUnavailableError =>
        each._tag === "StoryNotOwnerError" || each._tag === "StoryOwnerUnavailableError",
      (each) => Effect.fail(each),
    ),
    Match.when({ _tag: "StoryFencedError" }, () =>
      Effect.fail(new StoryNotOwnerError({ storyId })),
    ),
    Match.orElse((each) =>
      Effect.logWarning("Couldn't take ownership of a story", { storyId, cause: each._tag }).pipe(
        Effect.zipRight(
          Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
        ),
      ),
    ),
  );

export class StoryOwnerRegistry extends Effect.Service<StoryOwnerRegistry>()(
  "@reintersect/backend/collab/StoryOwnerRegistry",
  {
    scoped: Effect.gen(function* () {
      const lease = yield* StoryLease;
      const host = yield* StoryRoomHost;
      const { replicaKey } = yield* ReplicaIdentity;
      const { fingerprint } = yield* StoryCollabSchema;
      const services = yield* Effect.context<OwnedStoryServices>();

      const owned = yield* Ref.make(HashMap.empty<string, OwnedEntry>());
      const retiring = yield* Ref.make(HashSet.empty<string>());
      const draining = yield* Ref.make(false);
      const retirements = yield* FiberSet.make();

      const acquiring = yield* Ref.make(
        HashMap.empty<string, Deferred.Deferred<OwnedStory, StoryAcquireFailure>>(),
      );

      const detach = (storyId: string) =>
        Ref.modify(
          owned,
          (current) => [HashMap.get(current, storyId), HashMap.remove(current, storyId)] as const,
        );

      const stepDown = Effect.fn("StoryOwnerRegistry.stepDown")(function* (storyId: string) {
        yield* Effect.annotateCurrentSpan({ storyId });

        const entry = yield* detach(storyId);

        yield* Option.match(entry, {
          onNone: () => Effect.void,
          onSome: ({ scope }) => Scope.close(scope, Exit.void),
        });
      });

      const release = Effect.fn("StoryOwnerRegistry.release")(function* (storyId: string) {
        yield* Effect.annotateCurrentSpan({ storyId });

        const entry = HashMap.get(yield* Ref.get(owned), storyId);

        if (Option.isNone(entry)) return;

        const claimed = yield* Ref.modify(
          retiring,
          (current) => [!HashSet.has(current, storyId), HashSet.add(current, storyId)] as const,
        );

        if (!claimed) return;

        yield* Effect.gen(function* () {
          const sealed = yield* entry.value.story.seal.pipe(
            Effect.as(true),
            Effect.catchTags({
              StoryNotOwnerError: () => Effect.succeed(false),
              StoryOwnerUnavailableError: () =>
                Effect.logWarning("Couldn't seal a story before releasing it", { storyId }).pipe(
                  Effect.as(false),
                ),
            }),
          );

          yield* Effect.gen(function* () {
            yield* lease.release({ storyId, replicaKey });
            yield* publishStoryOwnerEvent({ _tag: "OwnerReleased", storyId });
          }).pipe(
            Effect.catchTag("RedisError", () =>
              Effect.logWarning("Couldn't release a story lease", { storyId }),
            ),
            Effect.when(() => sealed),
          );
          yield* stepDown(storyId);
        }).pipe(Effect.ensuring(Ref.update(retiring, HashSet.remove(storyId))));
      }, Effect.provide(services));

      const absorbInto = Effect.fn("StoryOwnerRegistry.absorbInto")(function* (
        storyId: string,
        intoStoryId: string,
      ) {
        yield* Effect.annotateCurrentSpan({ storyId, intoStoryId });

        const entry = HashMap.get(yield* Ref.get(owned), storyId);

        if (Option.isNone(entry)) return yield* new StoryNotOwnerError({ storyId });

        const claimed = yield* Ref.modify(
          retiring,
          (current) => [!HashSet.has(current, storyId), HashSet.add(current, storyId)] as const,
        );

        if (!claimed) return yield* new StoryNotOwnerError({ storyId });

        return yield* Effect.gen(function* () {
          yield* markStoryAbsorbed({ storyId, token: entry.value.story.token, intoStoryId });

          const revoked = yield* deliverStoryAccessChange({ _tag: "story", storyId }).pipe(
            Effect.catchTag("RedisError", () =>
              Effect.as(
                Effect.logWarning("Couldn't revoke a retired story's editors", { storyId }),
                false,
              ),
            ),
          );

          yield* entry.value.story.seal.pipe(
            Effect.catchTags({
              StoryNotOwnerError: () => Effect.void,
              StoryOwnerUnavailableError: () =>
                Effect.logWarning("Couldn't seal a story before retiring it", { storyId }),
            }),
          );

          const sealed = yield* Effect.either(entry.value.story.read({ gates: null }));

          yield* lease
            .release({ storyId, replicaKey })
            .pipe(
              Effect.catchTag("RedisError", () =>
                Effect.logWarning("Couldn't release a retired story's lease", { storyId }),
              ),
            );
          yield* stepDown(storyId);
          yield* publishStoryOwnerEvent({ _tag: "RoomsStale", storyId }).pipe(
            Effect.when(() => !revoked),
          );

          return yield* Either.map(sealed, ({ doc }) => doc);
        }).pipe(
          Effect.ensuring(Ref.update(retiring, HashSet.remove(storyId))),
          Effect.uninterruptible,
        );
      }, Effect.provide(services));

      const retire = (storyId: string, exit: OwnedStoryExit) =>
        exit === "lost" ? stepDown(storyId) : release(storyId);

      const takeOwnership = Effect.fn("StoryOwnerRegistry.takeOwnership")(
        function* (storyId: string) {
          const granted = yield* lease.acquire({ storyId, replicaKey });

          if (Option.isNone(granted)) return yield* new StoryNotOwnerError({ storyId });

          const scope = yield* Scope.make();

          const story = yield* Effect.gen(function* () {
            const doc = yield* ensureStoryDoc({
              storyId,
              lensVersion: LENS_VERSION,
              schemaFingerprint: fingerprint,
            });

            if (doc.absorbedIntoStoryId !== null) {
              return yield* new StoryNotFoundError({ storyId });
            }

            const fence = yield* acquireFence({ storyId, replicaKey });

            return yield* makeOwnedStory({
              storyId,
              salt: doc.secretSalt,
              token: fence.token,
              clean: fence.clean,
              views: fence.views,
              lease: granted.value,
            });
          }).pipe(
            Scope.extend(scope),
            Effect.tapErrorCause(() =>
              Scope.close(scope, Exit.void).pipe(
                Effect.zipRight(Effect.ignore(lease.release({ storyId, replicaKey }))),
              ),
            ),
          );

          yield* Ref.update(owned, HashMap.set(storyId, { story, scope }));
          yield* story.exit.pipe(
            Effect.flatMap((exit) => FiberSet.run(retirements, retire(storyId, exit))),
            Effect.interruptible,
            Effect.forkIn(scope),
          );

          return story;
        },
        (effect, storyId) =>
          effect.pipe(
            Effect.catchAll((error) => acquireFailure(storyId, error)),
            Effect.provide(services),
          ),
      );

      const acquire = Effect.fn("StoryOwnerRegistry.acquire")(function* (storyId: string) {
        yield* Effect.annotateCurrentSpan({ storyId });

        if (yield* Ref.get(draining)) {
          return yield* new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });
        }
        if (HashSet.has(yield* Ref.get(retiring), storyId)) {
          return yield* new StoryNotOwnerError({ storyId });
        }

        const existing = HashMap.get(yield* Ref.get(owned), storyId);

        if (Option.isSome(existing)) return existing.value.story;

        const pending = yield* Deferred.make<OwnedStory, StoryAcquireFailure>();

        const claimed = yield* Ref.modify(acquiring, (current) =>
          Option.match(HashMap.get(current, storyId), {
            onSome: (inFlight) => [inFlight, current] as const,
            onNone: () => [pending, HashMap.set(current, storyId, pending)] as const,
          }),
        );

        yield* Deferred.complete(pending, Effect.uninterruptible(takeOwnership(storyId))).pipe(
          Effect.ensuring(Ref.update(acquiring, HashMap.remove(storyId))),
          Effect.when(() => claimed === pending),
        );

        return yield* Deferred.await(claimed);
      });

      const drain = Effect.gen(function* () {
        yield* Ref.set(draining, true);

        const storyIds = HashMap.keys(yield* Ref.get(owned));

        yield* Effect.forEach(storyIds, release, {
          concurrency: DRAIN_CONCURRENCY,
          discard: true,
        });
        yield* host.closeAllClients;
      }).pipe(Effect.withSpan("StoryOwnerRegistry.drain"));

      yield* Effect.addFinalizer(() => drain);

      const lookup = Effect.fn("StoryOwnerRegistry.owned")(function* (storyId: string) {
        const current = yield* Ref.get(owned);
        const retired = yield* Ref.get(retiring);

        return Option.filter(
          Option.map(HashMap.get(current, storyId), ({ story }) => story),
          () => !HashSet.has(retired, storyId),
        );
      });

      return {
        acquire,
        owned: lookup,
        stepDown,
        release,
        absorbInto,
        drain,
        draining: Ref.get(draining),
      };
    }),
    dependencies: [
      StoryLease.Default,
      StoryPresence.Default,
      StoryCollabSchema.Default,
      ReplicaIdentity.Default,
    ],
  },
) {}
