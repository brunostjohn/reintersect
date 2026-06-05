import { Context, Effect, Layer } from "effect";
import { Loops } from "@/services";

export type LoopsContactSeed = {
  userId?: string | null;
  email?: string;
} & Record<string, string | number | boolean | null>;

export interface RecordedContactUpdate {
  userId?: string;
  email?: string;
  properties?: Record<string, string | number | boolean | null>;
  mailingLists?: Record<string, boolean>;
}

export interface RecordedEvent {
  eventName: string;
  userId?: string;
  email?: string;
  eventProperties?: Record<string, string | number | boolean>;
}

interface LoopsTestInternal {
  _updatedContacts: RecordedContactUpdate[];
  _sentEvents: RecordedEvent[];
  _contacts: () => LoopsContactSeed[];
}

export class LoopsTest extends Context.Tag("@reintersect/effect/testFixtures/loops")<
  LoopsTest,
  {
    getUpdatedContacts: Effect.Effect<RecordedContactUpdate[]>;
    getSentEvents: Effect.Effect<RecordedEvent[]>;
    setContacts: (contacts: LoopsContactSeed[]) => Effect.Effect<void>;
  }
>() {}

const LoopsTestLive = Layer.effect(
  LoopsTest,
  Effect.sync(() => {
    const updatedContacts: RecordedContactUpdate[] = [];
    const sentEvents: RecordedEvent[] = [];
    let contacts: LoopsContactSeed[] = [];

    return {
      getUpdatedContacts: Effect.succeed(updatedContacts),
      getSentEvents: Effect.succeed(sentEvents),
      setContacts: (next: LoopsContactSeed[]) =>
        Effect.sync(() => {
          contacts = next;
        }),
      _updatedContacts: updatedContacts,
      _sentEvents: sentEvents,
      _contacts: () => contacts,
    };
  }),
);

const LoopsTestService = Layer.effect(
  Loops,
  Effect.gen(function* () {
    const test = yield* LoopsTest;
    const internal = test as typeof test & LoopsTestInternal;

    const service = {
      updateContact: (params: RecordedContactUpdate) =>
        Effect.sync(() => {
          internal._updatedContacts.push(params);
          return { success: true, id: "test-contact" };
        }),
      updateContactIfPresent: (params: RecordedContactUpdate) => {
        const hasContent =
          Object.keys(params.properties ?? {}).length > 0 ||
          Object.keys(params.mailingLists ?? {}).length > 0;
        return hasContent
          ? Effect.sync(() => {
              internal._updatedContacts.push(params);
              return { success: true, id: "test-contact" };
            })
          : Effect.void;
      },
      findContact: (params: { userId?: string | null; email?: string }) =>
        Effect.sync(() =>
          internal
            ._contacts()
            .filter(
              (contact) =>
                (params.userId != null && contact.userId === params.userId) ||
                (params.email != null && contact.email === params.email),
            ),
        ),
      sendEvent: (params: RecordedEvent) =>
        Effect.sync(() => {
          internal._sentEvents.push(params);
          return { success: true };
        }),
    };

    return service as unknown as Loops;
  }),
);

export const LoopsTestLayer = Layer.mergeAll(
  LoopsTestLive,
  LoopsTestService.pipe(Layer.provide(LoopsTestLive)),
);
