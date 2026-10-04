<script lang="ts">
  import type { Snippet } from "svelte";
  import { OnboardingLandingSync, OnboardingRoleSync } from "$lib/components/onboarding";
  import OnboardingImportSync from "$lib/components/onboarding/OnboardingImportSync.svelte";
  import { ZeroInit } from "$lib/components/zero";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ZeroInit>
  <OnboardingRoleSync />
  <OnboardingImportSync />
  <OnboardingLandingSync />
  {@render children()}
</ZeroInit>
