<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { meMember, currentOrg } from "@reintersect/backend/zeroSchema";
  import { setUser, getClient, type FeatureFlagsIntegration } from "@sentry/sveltekit";
  import { posthog } from "$lib/posthog";

  const meMemberQuery = useZeroQuery((auth) => meMember(auth, { memberId: auth.memberId }));
  const activeOrg = useZeroQuery((auth) => currentOrg(auth, { memberId: auth.memberId }));

  $effect(() => {
    if (meMemberQuery.current?.user) {
      setUser({
        id: meMemberQuery.current?.user.id,
        email: meMemberQuery.current?.user.email,
        name: `${meMemberQuery.current?.user.firstName} ${meMemberQuery.current?.user.lastName}`,
        firstName: meMemberQuery.current?.user.firstName,
        lastName: meMemberQuery.current?.user.lastName,
      });

      if (!posthog._isIdentified()) {
        posthog.identify(meMemberQuery.current?.user.id, {
          email: meMemberQuery.current?.user.email,
          name: `${meMemberQuery.current?.user.firstName} ${meMemberQuery.current?.user.lastName}`,
          firstName: meMemberQuery.current?.user.firstName,
          lastName: meMemberQuery.current?.user.lastName,
        });

        if (activeOrg.current) {
          posthog.group("organization", activeOrg.current.id, {
            name: activeOrg.current.name,
            dateJoined: activeOrg.current.createdAt,
          });
        }
      }

      const featureFlags =
        getClient()?.getIntegrationByName<FeatureFlagsIntegration>("FeatureFlags");

      if (featureFlags) {
        posthog.onFeatureFlags((flags: string[], variants: Record<string, string | boolean>) => {
          flags.forEach((flag) => {
            featureFlags.addFeatureFlag(flag, true);
          });

          Object.entries(variants).forEach(([flag, value]) => {
            featureFlags.addFeatureFlag(flag, value);
          });
        });
      }
    }

    return () => {
      setUser(null);
      posthog.reset();
    };
  });
</script>
