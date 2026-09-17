<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { mutators, queries } from "@reintersect/zero";
  import { type FeatureFlagsIntegration, getClient, setUser } from "@sentry/sveltekit";
  import { onDestroy } from "svelte";
  import { clearAnalyticsContext, setAnalyticsContext } from "$lib/analytics";
  import { captureAppOpened } from "$lib/analytics/appOpened";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useIsDesktop } from "$lib/hooks";
  import { posthog } from "$lib/posthog";

  const isDesktop = useIsDesktop();
  const zero = useZero();
  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  const browserTimeZone = () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return undefined;
    }
  };

  $effect(() => {
    const member = meMemberQuery.current;
    const timeZone = browserTimeZone();

    if (!member || timeZone === undefined || member.timeZone === timeZone) return;

    zero.mutate(mutators.member.setTimeZone({ timeZone }));
  });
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

      const personProperties = {
        email: member.user.email,
        name: userDisplayName(member.user),
        firstName: member.user.firstName,
        lastName: member.user.lastName,
      };

      if (posthog._isIdentified()) {
        posthog.setPersonProperties(personProperties);
      } else {
        posthog.identify(member.user.id, personProperties);
      }

      if (activeOrg.current) {
        posthog.group("organization", activeOrg.current.id, {
          name: activeOrg.current.name,
          slug: activeOrg.current.slug,
          dateJoined: activeOrg.current.createdAt,
        });
      }

      captureAppOpened(isDesktop.current);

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
  });
</script>
