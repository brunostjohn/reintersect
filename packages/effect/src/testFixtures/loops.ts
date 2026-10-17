import type { LoopsClient } from "loops";
import { Context, Effect, Layer } from "effect";
import { Loops } from "#services/loops";

type LoopsContact = Awaited<ReturnType<LoopsClient["findContact"]>>[number];
type LoopsContactProperty = string | number | boolean | null;
type LoopsService = Parameters<typeof Loops.make>[0];

export type LoopsContactSeed = {
  id?: string;
  userId?: string | null;
  email?: string;
  firstName?: string | null;
  lastName?: string | null;
  source?: string;
  subscribed?: boolean;
  userGroup?: string;
  optInStatus?: "pending" | "accepted" | "rejected" | null;
} & Record<string, LoopsContactProperty>;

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

const TEST_CONTACT_ID = "loops-test-contact";
const TEST_CONTACT_EMAIL = "loops-test@reintersect.invalid";
const TEST_REMOVAL_QUOTA = { limit: 0, remaining: 0 };

const makeLoopsContact = (seed: LoopsContactSeed, index: number): LoopsContact => {
  const {
    id = `${TEST_CONTACT_ID}-${index + 1}`,
    email = TEST_CONTACT_EMAIL,
    firstName = null,
    lastName = null,
    source = "test",
    subscribed = true,
    userGroup = "test",
    userId = null,
    optInStatus = null,
    ...properties
  } = seed;

  // The SDK's Contact type gives mailingLists an object type while also
  // intersecting every property with a scalar index signature.
  return {
    ...properties,
    id,
    email,
    firstName,
    lastName,
    source,
    subscribed,
    userGroup,
    userId,
    mailingLists: {},
    optInStatus,
  } as LoopsContact;
};

export class LoopsTest extends Context.Tag("@reintersect/effect/testFixtures/loops")<
  LoopsTest,
  {
    getUpdatedContacts: Effect.Effect<RecordedContactUpdate[]>;
    getSentEvents: Effect.Effect<RecordedEvent[]>;
    setContacts: (contacts: LoopsContactSeed[]) => Effect.Effect<void>;
  }
>() {}

interface LoopsTestStateService {
  fixture: Context.Tag.Service<LoopsTest>;
  updatedContacts: RecordedContactUpdate[];
  sentEvents: RecordedEvent[];
  contacts: () => LoopsContact[];
}

class LoopsTestState extends Context.Tag("@reintersect/effect/testFixtures/LoopsTestState")<
  LoopsTestState,
  LoopsTestStateService
>() {}

const makeLoopsTestState = Effect.sync(() => {
  const updatedContacts: RecordedContactUpdate[] = [];
  const sentEvents: RecordedEvent[] = [];
  let contacts: LoopsContact[] = [];

  return {
    fixture: {
      getUpdatedContacts: Effect.succeed(updatedContacts),
      getSentEvents: Effect.succeed(sentEvents),
      setContacts: (next: LoopsContactSeed[]) =>
        Effect.sync(() => {
          contacts = next.map(makeLoopsContact);
        }),
    },
    updatedContacts,
    sentEvents,
    contacts: () => contacts,
  } satisfies LoopsTestStateService;
});

const LoopsTestStateLive = Layer.effect(LoopsTestState, makeLoopsTestState);

const LoopsTestLive = Layer.effect(
  LoopsTest,
  Effect.gen(function* () {
    const state = yield* LoopsTestState;
    return state.fixture;
  }),
);

const LoopsTestService = Layer.effect(
  Loops,
  Effect.gen(function* () {
    const state = yield* LoopsTestState;

    const service = {
      testApiKey: Effect.succeed({ success: true as const, teamName: "test" }),
      createContact: () => Effect.succeed({ success: true as const, id: TEST_CONTACT_ID }),
      updateContact: (params) =>
        Effect.sync(() => {
          state.updatedContacts.push(params);
          return { success: true as const, id: TEST_CONTACT_ID };
        }),
      updateContactIfPresent: (params) => {
        const hasContent =
          Object.keys(params.properties ?? {}).length > 0 ||
          Object.keys(params.mailingLists ?? {}).length > 0;
        return hasContent
          ? Effect.sync(() => {
              state.updatedContacts.push(params);
              return { success: true as const, id: TEST_CONTACT_ID };
            })
          : Effect.void;
      },
      findContact: (params) =>
        Effect.sync(() =>
          state
            .contacts()
            .filter(
              (contact) =>
                (params.userId != null && contact.userId === params.userId) ||
                (params.email != null && contact.email === params.email),
            ),
        ),
      deleteContact: () =>
        Effect.succeed({ success: true as const, message: "Contact deleted." as const }),
      checkContactSuppression: ({ email = TEST_CONTACT_EMAIL, userId }) =>
        Effect.succeed({
          contact: {
            id: TEST_CONTACT_ID,
            email,
            userId: userId ?? null,
          },
          isSuppressed: false,
          removalQuota: TEST_REMOVAL_QUOTA,
        }),
      removeContactSuppression: () =>
        Effect.succeed({
          success: true as const,
          message: "Loops test layer",
          removalQuota: TEST_REMOVAL_QUOTA,
        }),
      createContactProperty: () => Effect.succeed({ success: true }),
      getCustomProperties: () => Effect.succeed([]),
      getMailingLists: Effect.succeed([]),
      sendEvent: (params) =>
        Effect.sync(() => {
          state.sentEvents.push(params);
          return { success: true };
        }),
      sendTransactionalEmail: () => Effect.succeed({ success: true as const }),
      getTransactionalEmails: (params) =>
        Effect.succeed({
          pagination: {
            totalResults: 0,
            returnedResults: 0,
            perPage: params?.perPage ?? 20,
            totalPages: 0,
            nextCursor: null,
            nextPage: null,
          },
          data: [],
        }),
    } satisfies LoopsService;

    return Loops.make(service);
  }),
);

export const LoopsTestServiceLayer = LoopsTestService.pipe(Layer.provide(LoopsTestStateLive));

export const LoopsTestLayer = Layer.mergeAll(LoopsTestLive, LoopsTestService).pipe(
  Layer.provide(LoopsTestStateLive),
);
