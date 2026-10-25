import type { StagedEvent, StagedEventsShape } from "./types";
import { Duration, Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { API_URL } from "$lib/constants";
import { stagedApiLayer } from "./stagedApi";
import {
  broadcastStagedEvents,
  openStagedChannel,
  STAGED_ADOPT_MESSAGE,
  STAGED_HAND_OFF_MESSAGE,
  STAGED_RUN_MESSAGE,
  STAGED_SYNC_TAG,
  StagedAcceptedSchema,
  type StagedAdoptRequestSchema,
  StagedEventSchema,
  type StagedHandOffRequestSchema,
} from "./stagedChannel";
import { StagedEvents } from "./stagedPipeline";

const WORKER_ACK_TIMEOUT = Duration.millis(1500);

interface SyncRegistration {
  readonly sync: { readonly register: (tag: string) => Promise<void> };
}

const workerContainer = () =>
  Option.fromNullable(globalThis.navigator).pipe(
    Option.filter((navigator) => "serviceWorker" in navigator),
    Option.map(({ serviceWorker }) => serviceWorker),
  );

const workerController = () =>
  Option.flatMap(workerContainer(), ({ controller }) => Option.fromNullable(controller));

const supportsSync = (
  registration: ServiceWorkerRegistration,
): registration is ServiceWorkerRegistration & SyncRegistration => "sync" in registration;

const syncRegistration = Effect.gen(function* () {
  const container = yield* workerContainer();
  const registration = yield* Effect.tryPromise(() => container.getRegistration());

  return yield* Option.fromNullable(registration).pipe(Option.filter(supportsSync));
}).pipe(Effect.option);

export const stagedSyncSupported = syncRegistration.pipe(Effect.map(Option.isSome));

export const registerStagedSync = syncRegistration.pipe(
  Effect.flatMap(
    Option.match({
      onNone: () => Effect.void,
      onSome: (registration) =>
        Effect.tryPromise(() => registration.sync.register(STAGED_SYNC_TAG)).pipe(
          Effect.catchTag("UnknownException", () => Effect.void),
        ),
    }),
  ),
);

export const requestWorkerRun = (messageId: string) =>
  Option.match(workerController(), {
    onNone: () => Effect.succeed(false),
    onSome: (worker) =>
      Effect.async<boolean>((resume) => {
        const channel = new MessageChannel();

        channel.port1.onmessage = ({ data }) =>
          resume(Effect.succeed(Schema.is(StagedAcceptedSchema)(data)));
        worker.postMessage({ type: STAGED_RUN_MESSAGE, messageId }, [channel.port2]);

        return Effect.sync(() => channel.port1.close());
      }).pipe(
        Effect.timeoutTo({
          duration: WORKER_ACK_TIMEOUT,
          onTimeout: () => false,
          onSuccess: (accepted) => accepted,
        }),
      ),
  });

type StagedAdoptRequest = typeof StagedAdoptRequestSchema.Type;

type StagedHandOffRequest = typeof StagedHandOffRequestSchema.Type;

export const hasWorkerController = () => Option.isSome(workerController());

export const requestWorkerAdopt = (messageIds: StagedAdoptRequest["messageIds"]) =>
  Effect.sync(() => {
    const worker = workerController();
    const request: StagedAdoptRequest = { type: STAGED_ADOPT_MESSAGE, messageIds };

    if (Option.isSome(worker)) worker.value.postMessage(request);
  });

export const requestWorkerHandOff = (entries: StagedHandOffRequest["entries"]) =>
  Option.match(workerController(), {
    onNone: () => Effect.void,
    onSome: (worker) => {
      const request: StagedHandOffRequest = { type: STAGED_HAND_OFF_MESSAGE, entries };

      return Effect.try(() => worker.postMessage(request)).pipe(
        Effect.catchTag("UnknownException", () => Effect.void),
      );
    },
  });

export const openPageStagedEvents = (onEvent: (event: StagedEvent) => void) => {
  const channel = openStagedChannel();

  if (Option.isSome(channel)) {
    channel.value.onmessage = ({ data }) => {
      const event = Schema.decodeUnknownOption(StagedEventSchema)(data);

      if (Option.isSome(event)) onEvent(event.value);
    };
  }

  return {
    events: broadcastStagedEvents(channel, onEvent),
    close: () => {
      if (Option.isSome(channel)) channel.value.close();
    },
  };
};

export const makePageStagedRuntime = (events: StagedEventsShape) =>
  ManagedRuntime.make(Layer.merge(stagedApiLayer(API_URL), Layer.succeed(StagedEvents, events)));
