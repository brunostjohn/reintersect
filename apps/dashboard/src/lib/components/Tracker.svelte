<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { queries } from "@reintersect/zero";
  import { type FeatureFlagsIntegration, getClient, setUser } from "@sentry/sveltekit";
  import { onDestroy } from "svelte";
  import { clearAnalyticsContext, setAnalyticsContext } from "$lib/analytics";
  import { useZeroQuery } from "$lib/components/zero";
  import { posthog } from "$lib/posthog";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const activeOrg = useZeroQuery(() => queries.orgs.current());

  $effect(() => {
    const member = meMemberQuery.current;

    if (member?.user) {
      setAnalyticsContext({
        memberId: member.id,
        userId: member.user.id,
        workspaceId: activeOrg.current?.id,
      });

      setUser({
        id: member.user.id,
        email: member.user.email,
        name: userDisplayName(member.user),
        firstName: member.user.firstName,
        lastName: member.user.lastName,
      });

      if (!posthog._isIdentified()) {
        posthog.identify(member.user.id, {
          email: member.user.email,
          name: userDisplayName(member.user),
          firstName: member.user.firstName,
          lastName: member.user.lastName,
        });
      }

      if (activeOrg.current) {
        posthog.group("organization", activeOrg.current.id, {
          name: activeOrg.current.name,
          dateJoined: activeOrg.current.createdAt,
        });
      }

      const featureFlags =
        getClient()?.getIntegrationByName<FeatureFlagsIntegration>("FeatureFlags");

      if (featureFlags) {
        return posthog.onFeatureFlags(
          (flags: string[], variants: Record<string, string | boolean>) => {
            flags.forEach((flag) => {
              featureFlags.addFeatureFlag(flag, true);
            });

            Object.entries(variants).forEach(([flag, value]) => {
              featureFlags.addFeatureFlag(flag, value);
            });
          },
        );
      }
      return;
    }

    return;
  });

  onDestroy(() => {
    clearAnalyticsContext();
    setUser(null);
    posthog.reset();
  });
</script>
