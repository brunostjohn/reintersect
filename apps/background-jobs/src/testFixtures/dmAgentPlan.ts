import type { CircleAgentSchedulingService } from "#circleAgent/scheduling";
import type { DmExtrasSchedulingService } from "#dmExtras/scheduling";
import { KeyValueStore } from "@effect/platform";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import { DmExtrasScheduling } from "#dmExtras/scheduling";

const unexpected = (what: string) => () => Effect.die(`${what} is not expected in this test`);

export interface DmPlanServicesOptions {
  readonly runGeneration?: CircleAgentSchedulingService["scheduleRunGeneration"];
  readonly callReminder?: DmExtrasSchedulingService["callReminder"];
}

export const dmPlanServices = ({
  runGeneration = unexpected("a run"),
  callReminder = unexpected("a call reminder"),
}: DmPlanServicesOptions = {}) =>
  Layer.mergeAll(
    Layer.succeed(RedisClientService, {
      get: () => Effect.succeed(null),
      set: () => Effect.succeed(true),
      synchronizedMutex: () => ({
        unsafeLock: Effect.void,
        passLock: () => Effect.void,
        unlock: Effect.void,
      }),
    } as never),
    makeUserModelCredentialsTestLayer({ hasCredentials: false }),
    KeyValueStore.layerMemory,
    Layer.succeed(CircleAgentScheduling, {
      scheduleRunGeneration: runGeneration,
      scheduleDecisionGathering: unexpected("decision gathering"),
      scheduleReplyFollowUps: unexpected("a reply follow-up"),
      scheduleBindPostResources: unexpected("resource binding"),
      scheduleTurnAfterBusyThread: unexpected("a turn retry"),
    }),
    Layer.succeed(DmExtrasScheduling, {
      structure: unexpected("structuring"),
      pairMemory: unexpected("pair memory"),
      callPromises: unexpected("call promises"),
      promiseCheck: unexpected("a promise check"),
      callReminder,
    }),
  );
