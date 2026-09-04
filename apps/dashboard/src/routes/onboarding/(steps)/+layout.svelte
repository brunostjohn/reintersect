<script lang="ts">
  import type { Snippet } from "svelte";
  import { OnboardingLandingSync, OnboardingRoleSync } from "$lib/components/onboarding";
  import { ZeroInit } from "$lib/components/zero";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ZeroInit>
  <OnboardingRoleSync />
  <OnboardingLandingSync />
  {@render children()}
</ZeroInit>
