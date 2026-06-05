import type { Event } from "@/services/marketing/events";
import type { SyncPaidStatusOptions } from "@/services/marketing/syncPaidStatus";
import type {
  CaptureEventOptions,
  OnboardUserOptions,
  RecordConversionOnceOptions,
  RecordMilestoneOnceOptions,
  SetMailingListsOptions,
  UpdateLoopsNameOptions,
  UpdateUserPropertiesOptions,
} from "@/services/marketing/types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { AttioService } from "@/services/attio";
import { Loops } from "@/services/loops";
import { captureEvent } from "@/services/marketing/captureEvent";
import { MILESTONES } from "@/services/marketing/constants";
import { onboardUserLoops } from "@/services/marketing/onboardLoops";
import { resolveUser } from "@/services/marketing/resolveUser";
import { setMailingLists } from "@/services/marketing/setMailingLists";
import { syncPaidStatus } from "@/services/marketing/syncPaidStatus";
import { updateLoopsUser } from "@/services/marketing/updateLoopsName";
import { updateUserPropertiesLoops } from "@/services/marketing/updateUserPropertiesLoops";
import { updateUserPropertiesOnceLoops } from "@/services/marketing/updateUserPropertiesOnceLoops";
import { addToWaitlist } from "@/services/marketing/waitlist";
import { S3Service } from "@/services/s3";

export class MarketingService extends Effect.Service<MarketingService>()(
  "@reintersect/effect/services/MarketingService",
  {
    dependencies: [AttioService.Default, Loops.Default, PrismaService.Default, S3Service.Default],

    effect: Effect.gen(function* () {
      const attio = yield* AttioService;
      const loops = yield* Loops;
      const s3 = yield* S3Service;
      const db = yield* PrismaService;

      const onboardUser = Effect.fn("MarketingService.onboardUser")(function* (
        opts: OnboardUserOptions,
      ) {
        yield* onboardUserLoops(opts, loops, db, s3);
      });

      const updateUserProperties = Effect.fn("MarketingService.updateUserProperties")(function* (
        opts: UpdateUserPropertiesOptions,
      ) {
        yield* updateUserPropertiesLoops(opts, loops, db);
      });

      const updateUserPropertiesOnce = Effect.fn("MarketingService.updateUserPropertiesOnce")(
        function* (opts: UpdateUserPropertiesOptions) {
          return yield* updateUserPropertiesOnceLoops(opts, loops, db);
        },
      );

      const recordMilestoneOnce = Effect.fn("MarketingService.recordMilestoneOnce")(function* ({
        milestone,
        ...userOptions
      }: RecordMilestoneOnceOptions) {
        const user = yield* resolveUser(userOptions, db);
        const { property, event } = MILESTONES[milestone];
        const written = yield* updateUserPropertiesOnceLoops(
          { user, [property]: new Date().toISOString() },
          loops,
          db,
        );

        const recorded = written.includes(property);
        if (recorded) yield* captureEvent(event, { user }, loops);

        return recorded;
      });

      const recordConversionOnce = Effect.fn("MarketingService.recordConversionOnce")(function* ({
        organizationId,
        plan,
      }: RecordConversionOnceOptions) {
        const { user } = yield* db.member.findFirstOrThrow({
          where: { organizationId, role: "owner", deactivated: false },
          select: { user: true },
        });

        const written = yield* updateUserPropertiesOnceLoops(
          { user, convertedAt: new Date().toISOString() },
          loops,
          db,
        );

        const recorded = written.includes("convertedAt");
        if (recorded) yield* captureEvent("userConverted", { user, plan }, loops);

        return recorded;
      });

      return {
        /**
         * Onboard a user. This will upsert the contact in Loops and set requested properties and mailing lists.
         */
        onboardUser,

        setMailingLists: (opts: SetMailingListsOptions) => setMailingLists(opts, loops),

        addToWaitlist: (email: string) => addToWaitlist(email, loops, attio),

        captureEvent: <E extends Event, PayloadType extends CaptureEventOptions<E>>(
          event: E,
          options: PayloadType,
        ) => captureEvent(event, options, loops),

        recordConversionOnce,

        recordMilestoneOnce,

        updateLoopsUser: (opts: UpdateLoopsNameOptions) => updateLoopsUser(opts, db, s3, loops),

        updateUserProperties,

        /**
         * Like updateUserProperties, but only sets properties that are not
         * already present on the contact. Returns the keys that were newly
         * written, so callers can fire a milestone event exactly once.
         */
        updateUserPropertiesOnce,

        /**
         * Reconciles the workspace owner's contact with the org's current paid
         * state (isPaying/plan, churn/resubscribe transitions + events) from the
         * org's subscription rows. Idempotent.
         */
        syncPaidStatus: (opts: SyncPaidStatusOptions) => syncPaidStatus(opts, loops),
      };
    }),
  },
) {}
