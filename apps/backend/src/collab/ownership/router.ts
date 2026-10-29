import type { PrismaService } from "@reintersect/database";
import type { OwnedStory } from "#collab/owner/types";
import type { ReplicaRpcRejectedError } from "#collab/ownership/rpc";
import { Duration, Effect, Option, Predicate, Ref, Schedule } from "effect";
import { STORY_COLLAB_LEASE_TTL } from "#collab/config";
import { absorbSourceIds, durableAbsorb, prepareWrite, unabsorbedSources } from "#collab/owner/ops";
import { StoryCollabSchema } from "#collab/owner/schema";
import { restoreAbsorbed } from "#collab/ownership/absorbed";
import { StoryLease } from "#collab/ownership/lease";
import {
  type EnsureViewCommand,
  EnsureViewRpc,
  type LoadViewCommand,
  LoadViewRpc,
  type ReadStoryCommand,
  ReadStoryRpc,
  type RetireStoryCommand,
  RetireStoryRpc,
  type SubmitWriteCommand,
  SubmitWriteRpc,
} from "#collab/ownership/ownerRpc";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { handleReplicaRpc } from "#collab/ownership/rpcContract";
import {
  type StoryLeakRefusedError,
  type StoryNotFoundError,
  StoryNotOwnerError,
  StoryOwnerUnavailableError,
  type StoryViewStaleError,
} from "#collab/types";

export const STORY_ROUTE_ATTEMPTS = 3;

const LEASE_HANDOFF_POLL = Schedule.spaced(Duration.millis(250));

const ROUTE_RETRY = Schedule.spaced(Duration.millis(200));

const SUBMIT_WRITE_RPC_TIMEOUT = Duration.seconds(8);

const RETIRE_STORY_RPC_TIMEOUT = Duration.seconds(8);

type RouteFailure =
  | StoryNotFoundError
  | StoryViewStaleError
  | StoryLeakRefusedError
  | StoryNotOwnerError
  | StoryOwnerUnavailableError
  | ReplicaRpcRejectedError;

interface RouteOptions<A> {
  readonly storyId: string;
  readonly local: (owned: OwnedStory) => Effect.Effect<A, RouteFailure>;
  readonly remote: (owner: string) => Effect.Effect<A, RouteFailure>;
}

const isRetryable = (error: RouteFailure) =>
  Predicate.isTagged(error, "StoryNotOwnerError") ||
  Predicate.isTagged(error, "StoryOwnerUnavailableError") ||
  Predicate.isTagged(error, "ReplicaRpcRejectedError");

export class StoryOwnerRouter extends Effect.Service<StoryOwnerRouter>()(
  "@reintersect/backend/collab/StoryOwnerRouter",
  {
    effect: Effect.gen(function* () {
      const registry = yield* StoryOwnerRegistry;
      const lease = yield* StoryLease;
      const rpc = yield* ReplicaRpc;
      const { replicaKey } = yield* ReplicaIdentity;
      const services = yield* Effect.context<PrismaService | StoryCollabSchema>();

      const holderOf = (storyId: string) =>
        lease
          .holder(storyId)
          .pipe(
            Effect.catchTag("RedisError", () =>
              Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
            ),
          );

      const awaitHandoff = (storyId: string, owner: string) =>
        holderOf(storyId).pipe(
          Effect.repeat({
            schedule: LEASE_HANDOFF_POLL,
            while: (holder) => Option.contains(holder, owner),
          }),
          Effect.timeoutOption(STORY_COLLAB_LEASE_TTL),
          Effect.ignore,
        );

      const localOwner = (storyId: string) =>
        Effect.flatMap(
          registry.owned(storyId),
          Option.match({ onNone: () => registry.acquire(storyId), onSome: Effect.succeed }),
        );

      const route = <A>({ storyId, local, remote }: RouteOptions<A>) =>
        Effect.gen(function* () {
          const unanswered = yield* Ref.make(Option.none<string>());

          const attempt = Effect.gen(function* () {
            yield* Option.match(yield* Ref.get(unanswered), {
              onNone: () => Effect.void,
              onSome: (owner) => awaitHandoff(storyId, owner),
            });

            const holder = yield* holderOf(storyId);

            return yield* Option.match(
              Option.filter(holder, (owner) => owner !== replicaKey),
              {
                onNone: () => Effect.flatMap(localOwner(storyId), local),
                onSome: (owner) =>
                  remote(owner).pipe(
                    Effect.tapError(() => Ref.set(unanswered, Option.some(owner))),
                  ),
              },
            );
          });

          return yield* attempt.pipe(
            Effect.retry({
              schedule: ROUTE_RETRY,
              times: STORY_ROUTE_ATTEMPTS - 1,
              while: isRetryable,
            }),
            Effect.catchTags({
              StoryNotOwnerError: () =>
                Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
              ReplicaRpcRejectedError: () =>
                Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
            }),
            Effect.tapErrorTag("StoryOwnerUnavailableError", ({ reason }) =>
              Effect.logWarning("Couldn't reach a story owner", { storyId, reason }),
            ),
          );
        });

      const readStory = Effect.fn("StoryOwnerRouter.readStory")(
        (storyId: string, command: ReadStoryCommand) =>
          route({
            storyId,
            local: (owned) => owned.read(command.request),
            remote: (to) =>
              rpc.call({ definition: ReadStoryRpc, storyId, to, payload: { storyId, command } }),
          }),
      );

      const retireStory = Effect.fn("StoryOwnerRouter.retireStory")(
        (storyId: string, command: RetireStoryCommand) =>
          route({
            storyId,
            local: () => registry.absorbInto(storyId, command.intoStoryId),
            remote: (to) =>
              rpc.call({
                definition: RetireStoryRpc,
                storyId,
                to,
                payload: { storyId, command },
                timeout: RETIRE_STORY_RPC_TIMEOUT,
              }),
          }),
      );

      const submitWrite = Effect.fn("StoryOwnerRouter.submitWrite")(function* (
        storyId: string,
        command: SubmitWriteCommand,
      ) {
        const request = durableAbsorb(command.request);
        const restoreSources = (sourceIds: ReadonlyArray<string>) =>
          Effect.forEach(
            sourceIds,
            (sourceId) => restoreAbsorbed({ storyId: sourceId, intoStoryId: storyId }),
            { discard: true },
          );

        const result = yield* prepareWrite({
          storyId,
          request,
          retire: (sourceId) =>
            retireStory(sourceId, { _tag: "RetireStory", intoStoryId: storyId }),
        }).pipe(
          Effect.flatMap((prepared) =>
            route({
              storyId,
              local: (owned) =>
                owned.submitWrite(request, prepared).pipe(
                  Effect.timeoutFail({
                    duration: SUBMIT_WRITE_RPC_TIMEOUT,
                    onTimeout: () => new StoryOwnerUnavailableError({ storyId, reason: "timeout" }),
                  }),
                ),
              remote: (to) =>
                rpc.call({
                  definition: SubmitWriteRpc,
                  storyId,
                  to,
                  payload: { storyId, command: { ...command, request }, prepared },
                  timeout: SUBMIT_WRITE_RPC_TIMEOUT,
                }),
            }),
          ),
          Effect.tapErrorTag("StoryNotFoundError", () =>
            restoreSources(absorbSourceIds(storyId, request)),
          ),
        );

        yield* restoreSources(unabsorbedSources({ storyId, request, result }));

        return result;
      }, Effect.provide(services));

      return {
        ensureView: Effect.fn("StoryOwnerRouter.ensureView")(
          (storyId: string, command: EnsureViewCommand) =>
            route({
              storyId,
              local: (owned) => owned.ensureView({ signature: command.signature }),
              remote: (to) =>
                rpc.call({ definition: EnsureViewRpc, storyId, to, payload: { storyId, command } }),
            }),
        ),
        loadView: Effect.fn("StoryOwnerRouter.loadView")(
          (storyId: string, command: LoadViewCommand) =>
            route({
              storyId,
              local: (owned) => owned.loadView({ room: command.room }),
              remote: (to) =>
                rpc.call({ definition: LoadViewRpc, storyId, to, payload: { storyId, command } }),
            }),
        ),
        submitWrite,
        readStory,
        retireStory,
      };
    }),
    dependencies: [
      StoryOwnerRegistry.Default,
      StoryLease.Default,
      ReplicaRpc.Default,
      ReplicaIdentity.Default,
      StoryCollabSchema.Default,
    ],
  },
) {}

export const storyOwnerRpcHandlers = Effect.gen(function* () {
  const registry = yield* StoryOwnerRegistry;

  const ownedHere = (storyId: string) =>
    Effect.flatMap(
      registry.owned(storyId),
      Option.match({
        onNone: () => Effect.fail(new StoryNotOwnerError({ storyId })),
        onSome: Effect.succeed,
      }),
    );

  const ownedOrAcquired = (storyId: string) =>
    Effect.flatMap(
      registry.owned(storyId),
      Option.match({ onNone: () => registry.acquire(storyId), onSome: Effect.succeed }),
    );

  return yield* Effect.all([
    handleReplicaRpc(EnsureViewRpc, ({ storyId, command }) =>
      Effect.flatMap(ownedHere(storyId), (owned) =>
        owned.ensureView({ signature: command.signature }),
      ),
    ),
    handleReplicaRpc(LoadViewRpc, ({ storyId, command }) =>
      Effect.flatMap(ownedHere(storyId), (owned) => owned.loadView({ room: command.room })),
    ),
    handleReplicaRpc(SubmitWriteRpc, ({ storyId, command, prepared }) =>
      Effect.flatMap(ownedHere(storyId), (owned) => owned.submitWrite(command.request, prepared)),
    ),
    handleReplicaRpc(ReadStoryRpc, ({ storyId, command }) =>
      Effect.flatMap(ownedOrAcquired(storyId), (owned) => owned.read(command.request)),
    ),
    handleReplicaRpc(RetireStoryRpc, ({ storyId, command }) =>
      registry.absorbInto(storyId, command.intoStoryId),
    ),
  ]);
});
