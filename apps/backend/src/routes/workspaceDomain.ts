import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { WorkspaceDomainRPC } from "#rpc";
import { requireOwner } from "#workspaceDomains/access";
import {
  claimDomain,
  previewDomainClaim,
  releaseDomain,
  setDomainAutoJoin,
} from "#workspaceDomains/claims";
import { applyDomainLogo } from "#workspaceDomains/domainLogo";

export const WorkspaceDomainRPCLive = WorkspaceDomainRPC.toLayer(
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService;

    return {
      PreviewWorkspaceDomain: Effect.fn("workspaceDomain.previewWorkspaceDomain")(
        function* ({ domain }) {
          const { member, user } = yield* CurrentOrgAndMember;

          yield* requireOwner(member);

          return yield* previewDomainClaim({ domain, ownerEmail: user.email });
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspaceDomain.previewWorkspaceDomain", { cause: e }),
        ),
      ),
      ClaimWorkspaceDomain: Effect.fn("workspaceDomain.claimWorkspaceDomain")(
        function* ({ domain, autoJoin }) {
          const { org, member, user } = yield* CurrentOrgAndMember;

          yield* requireOwner(member);

          const claimed = yield* claimDomain({
            organizationId: org.id,
            ownerEmail: user.email,
            domain,
            autoJoin,
          });

          yield* analytics
            .sessionFromAuth({ org, member, user })
            .capture("workspace_domain_claimed", { domain: claimed.domain, auto_join: autoJoin });

          yield* Effect.forkDaemon(
            applyDomainLogo({ organizationId: org.id, domain: claimed.domain }),
          );

          return claimed;
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspaceDomain.claimWorkspaceDomain", { cause: e }),
        ),
      ),
      ReleaseWorkspaceDomain: Effect.fn("workspaceDomain.releaseWorkspaceDomain")(
        function* () {
          const { org, member, user } = yield* CurrentOrgAndMember;

          yield* requireOwner(member);

          const released = yield* releaseDomain(org.id);

          yield* Option.match(released, {
            onNone: () => Effect.void,
            onSome: (domain) =>
              analytics
                .sessionFromAuth({ org, member, user })
                .capture("workspace_domain_released", { domain }),
          });

          return { domain: Option.getOrNull(released) };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspaceDomain.releaseWorkspaceDomain", { cause: e }),
        ),
      ),
      SetWorkspaceDomainAutoJoin: Effect.fn("workspaceDomain.setWorkspaceDomainAutoJoin")(
        function* ({ enabled }) {
          const { org, member, user } = yield* CurrentOrgAndMember;

          yield* requireOwner(member);

          const toggled = yield* setDomainAutoJoin({ organizationId: org.id, enabled });

          yield* analytics
            .sessionFromAuth({ org, member, user })
            .capture("workspace_domain_auto_join_toggled", {
              domain: toggled.domain,
              enabled: toggled.enabled,
            });

          return toggled;
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspaceDomain.setWorkspaceDomainAutoJoin", {
            cause: e,
          }),
        ),
      ),
    };
  }),
);
