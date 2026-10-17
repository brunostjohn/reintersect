import type { CreateContactOptions, CreateEmailOptions, LegacyCreateContactOptions } from "resend";
import { Context, Effect, Layer } from "effect";
import { Resend } from "#services/resend";

interface SentEmail {
  payload: CreateEmailOptions;
}

interface CreatedContact {
  payload: CreateContactOptions | LegacyCreateContactOptions;
}

export class ResendTest extends Context.Tag("@reintersect/effect/testFixtures/resend")<
  ResendTest,
  {
    getSentEmails: Effect.Effect<SentEmail[]>;
    getCreatedContacts: Effect.Effect<CreatedContact[]>;
  }
>() {}

const ResendTestLive = Layer.effect(
  ResendTest,
  Effect.sync(() => {
    const sentEmails = [] as SentEmail[];
    const createdContacts = [] as CreatedContact[];

    return {
      getSentEmails: Effect.succeed(sentEmails),
      getCreatedContacts: Effect.succeed(createdContacts),
    };
  }),
);

const ResendTestService = Layer.effect(
  Resend,
  Effect.gen(function* () {
    const resend = yield* ResendTest;

    return {
      _tag: "@reintersect/backend/resend/Resend" as const,
      emails: {
        send: (payload: CreateEmailOptions) =>
          Effect.gen(function* () {
            const emails = yield* resend.getSentEmails;
            emails.push({ payload });
            return { id: `test-email-${emails.length}` } as any;
          }),
      },
      contacts: {
        create: (payload: CreateContactOptions | LegacyCreateContactOptions) =>
          Effect.gen(function* () {
            const contacts = yield* resend.getCreatedContacts;
            contacts.push({ payload });
            return { id: `test-contact-${contacts.length}` } as any;
          }),
        list: () =>
          Effect.gen(function* () {
            const contacts = yield* resend.getCreatedContacts;
            return {
              data: contacts.map((c, i) => ({ id: `test-contact-${i + 1}`, ...c.payload })),
            } as any;
          }),
      },
    };
  }),
);

export const ResendTestLayer = Layer.mergeAll(
  ResendTestLive,
  ResendTestService.pipe(Layer.provide(ResendTestLive)),
);
