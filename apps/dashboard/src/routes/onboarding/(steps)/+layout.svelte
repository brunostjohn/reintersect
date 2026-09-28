<script lang="ts">
  import type { Snippet } from "svelte";
  import { OnboardingLandingSync, OnboardingRoleSync } from "$lib/components/onboarding";
  import OnboardingSlackSync from "$lib/components/onboarding/OnboardingSlackSync.svelte";
  import { ZeroInit } from "$lib/components/zero";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ZeroInit>
  <OnboardingRoleSync />
  <OnboardingSlackSync />
  <OnboardingLandingSync />
  {@render children()}
</ZeroInit>
