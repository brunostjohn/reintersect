import { Config, Effect, Redacted } from "effect";
import { LoopsClient } from "loops";
import {
  LoopsCheckContactSuppressionCause,
  LoopsCreateCause,
  LoopsCreateContactCause,
  LoopsCreateContactPropertyCause,
  LoopsDeleteContactCause,
  LoopsError,
  LoopsFindContactCause,
  LoopsGetCustomPropertiesCause,
  LoopsGetMailingListsCause,
  LoopsGetTransactionalEmailsCause,
  LoopsRemoveContactSuppressionCause,
  LoopsSendEventCause,
  LoopsSendTransactionalEmailCause,
  LoopsTestApiKeyCause,
  LoopsUpdateContactCause,
} from "@/errors/loops";

export class Loops extends Effect.Service<Loops>()("@reintersect/effect/services/Loops", {
  effect: Effect.gen(function* () {
    const loopsApiKey = yield* Config.redacted("LOOPS_API_KEY");

    const loops = yield* Effect.try({
      try: () => new LoopsClient(Redacted.value(loopsApiKey)),
      catch: (error) =>
        new LoopsError({
          message: "Failed to create Loops client",
          cause: new LoopsCreateCause({
            originalError: error,
          }),
        }),
    });

    const updateContact = (params: Parameters<typeof loops.updateContact>[0]) =>
      Effect.tryPromise({
        try: () => loops.updateContact(params),
        catch: (error) =>
          new LoopsError({
            message: "Failed to update Loops contact",
            cause: new LoopsUpdateContactCause({
              originalError: error,
            }),
          }),
      });

    return {
      testApiKey: Effect.tryPromise({
        try: () => loops.testApiKey(),
        catch: (error) =>
          new LoopsError({
            message: "Failed to test Loops API key",
            cause: new LoopsTestApiKeyCause({
              originalError: error,
            }),
          }),
      }),
      createContact: (params: Parameters<typeof loops.createContact>[0]) =>
        Effect.tryPromise({
          try: () => loops.createContact(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to create Loops contact",
              cause: new LoopsCreateContactCause({
                originalError: error,
              }),
            }),
        }),
      updateContact,

      /**
       * Like {@link updateContact}, but skips the network call entirely when
       * there is nothing to write (both `properties` and `mailingLists` empty).
       */
      updateContactIfPresent: (params: Parameters<typeof loops.updateContact>[0]) => {
        const hasContent =
          Object.keys(params.properties ?? {}).length > 0 ||
          Object.keys(params.mailingLists ?? {}).length > 0;
        return hasContent ? updateContact(params) : Effect.void;
      },
      findContact: (params: Parameters<typeof loops.findContact>[0]) =>
        Effect.tryPromise({
          try: () => loops.findContact(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to find Loops contact",
              cause: new LoopsFindContactCause({
                originalError: error,
              }),
            }),
        }),
      deleteContact: (params: Parameters<typeof loops.deleteContact>[0]) =>
        Effect.tryPromise({
          try: () => loops.deleteContact(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to delete Loops contact",
              cause: new LoopsDeleteContactCause({
                originalError: error,
              }),
            }),
        }),
      checkContactSuppression: (params: Parameters<typeof loops.checkContactSuppression>[0]) =>
        Effect.tryPromise({
          try: () => loops.checkContactSuppression(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to check Loops contact suppression",
              cause: new LoopsCheckContactSuppressionCause({
                originalError: error,
              }),
            }),
        }),
      removeContactSuppression: (params: Parameters<typeof loops.removeContactSuppression>[0]) =>
        Effect.tryPromise({
          try: () => loops.removeContactSuppression(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to remove Loops contact suppression",
              cause: new LoopsRemoveContactSuppressionCause({
                originalError: error,
              }),
            }),
        }),
      createContactProperty: (
        name: Parameters<typeof loops.createContactProperty>[0],
        type: Parameters<typeof loops.createContactProperty>[1],
      ) =>
        Effect.tryPromise({
          try: () => loops.createContactProperty(name, type),
          catch: (error) =>
            new LoopsError({
              message: "Failed to create Loops contact property",
              cause: new LoopsCreateContactPropertyCause({
                originalError: error,
              }),
            }),
        }),
      getCustomProperties: (list?: Parameters<typeof loops.getCustomProperties>[0]) =>
        Effect.tryPromise({
          try: () => loops.getCustomProperties(list),
          catch: (error) =>
            new LoopsError({
              message: "Failed to get Loops custom properties",
              cause: new LoopsGetCustomPropertiesCause({
                originalError: error,
              }),
            }),
        }),
      getMailingLists: Effect.tryPromise({
        try: () => loops.getMailingLists(),
        catch: (error) =>
          new LoopsError({
            message: "Failed to get Loops mailing lists",
            cause: new LoopsGetMailingListsCause({
              originalError: error,
            }),
          }),
      }),
      sendEvent: (params: Parameters<typeof loops.sendEvent>[0]) =>
        Effect.tryPromise({
          try: () => loops.sendEvent(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to send Loops event",
              cause: new LoopsSendEventCause({
                originalError: error,
              }),
            }),
        }),
      sendTransactionalEmail: (params: Parameters<typeof loops.sendTransactionalEmail>[0]) =>
        Effect.tryPromise({
          try: () => loops.sendTransactionalEmail(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to send Loops transactional email",
              cause: new LoopsSendTransactionalEmailCause({
                originalError: error,
              }),
            }),
        }),
      getTransactionalEmails: (params?: Parameters<typeof loops.getTransactionalEmails>[0]) =>
        Effect.tryPromise({
          try: () => loops.getTransactionalEmails(params),
          catch: (error) =>
            new LoopsError({
              message: "Failed to get Loops transactional emails",
              cause: new LoopsGetTransactionalEmailsCause({
                originalError: error,
              }),
            }),
        }),
    };
  }),
}) {}
