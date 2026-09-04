import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { UnauthorizedError } from "#errors/index";
import { CurrentSessionAndUser } from "#middleware/auth/definition";
import { DomainJoinRPC } from "#rpc";
import { BetterAuth } from "#services/index";
import {
  acceptDomainJoinOffer,
  dismissDomainJoinOffer,
  restoreDomainJoinOffer,
} from "#workspaceDomains/joinOffer";

export const DomainJoinRPCLive = DomainJoinRPC.toLayer(
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService;

    return {
      AcceptDomainJoinOffer: Effect.fn("domainJoin.acceptDomainJoinOffer")(
        function* ({ organizationId }, { headers }) {
          const auth = yield* BetterAuth;

          const { session, user } = yield* auth.session.get(headers);

          if (!(session && user)) {
            return yield* new UnauthorizedError({ message: "Unauthorized" });
          }

          const { memberId } = yield* acceptDomainJoinOffer({
            email: user.email,
            headers,
            organizationId,
            userId: user.id,
          });

          return { organizationId, memberId };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle domainJoin.acceptDomainJoinOffer", { cause: e }),
        ),
      ),
      DismissDomainJoinOffer: Effect.fn("domainJoin.dismissDomainJoinOffer")(
        function* ({ organizationId }) {
          const { user } = yield* CurrentSessionAndUser;

          yield* dismissDomainJoinOffer({ organizationId, userId: user.id });

          yield* analytics
            .forSubject({ userId: user.id, orgId: organizationId })
            .capture("domain_join_offer_dismissed", { target_workspace_id: organizationId });

          return { dismissed: true as const };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle domainJoin.dismissDomainJoinOffer", { cause: e }),
        ),
      ),
      RestoreDomainJoinOffer: Effect.fn("domainJoin.restoreDomainJoinOffer")(
        function* ({ organizationId }) {
          const { user } = yield* CurrentSessionAndUser;

          yield* restoreDomainJoinOffer({ organizationId, userId: user.id });

          yield* analytics
            .forSubject({ userId: user.id, orgId: organizationId })
            .capture("domain_join_offer_dismissal_cleared", {
              target_workspace_id: organizationId,
            });

          return { restored: true as const };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle domainJoin.restoreDomainJoinOffer", { cause: e }),
        ),
      ),
    };
  }),
);
