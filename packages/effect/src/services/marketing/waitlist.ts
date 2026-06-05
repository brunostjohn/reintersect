import type { AttioService } from "@/services/attio";
import type { Loops } from "@/services/loops";
import { Effect } from "effect";
import { ATTIO_WAITLIST_LIST_ID, LOOPS_WAITLIST_LIST_ID } from "@/services/marketing/constants";
import { buildProperties } from "@/services/marketing/properties";

export const addToWaitlist = Effect.fn("MarketingService.addToWaitlist")(function* (
  email: string,
  loops: Loops,
  attio: AttioService,
) {
  const addToAttio = attio.records
    .assert({
      object: "people",
      matchingAttribute: "email_addresses",
      requestBody: {
        data: {
          values: {
            email_addresses: [email],
          },
        },
      },
    })
    .pipe(
      Effect.andThen(
        ({
          data: {
            id: { recordId },
          },
        }) =>
          attio.entries.assert({
            list: ATTIO_WAITLIST_LIST_ID,
            requestBody: {
              data: {
                parentObject: "people",
                parentRecordId: recordId,
                entryValues: {},
              },
            },
          }),
      ),
    );

  const addToLoops = Effect.gen(function* () {
    const [preExistingContact] = yield* loops.findContact({
      email,
    });

    const hasSource = !!preExistingContact?.source;
    const alreadyOnWaitlist = preExistingContact?.onWaitlist === true;

    yield* loops.updateContact({
      email,
      properties: {
        onWaitlist: true,
        onWaitlistAt: new Date().toISOString(),
        ...buildProperties({ source: hasSource ? undefined : "waitlist" }),
      },
      mailingLists: {
        [LOOPS_WAITLIST_LIST_ID]: true,
      },
    });

    if (!alreadyOnWaitlist) {
      yield* loops.sendEvent({ email, eventName: "userAddedToWaitlist" });
    }
  });

  yield* Effect.all([addToAttio, addToLoops], { concurrency: "unbounded" });
});
