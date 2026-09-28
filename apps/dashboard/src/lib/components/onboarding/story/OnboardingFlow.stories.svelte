<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OnboardingFlowPlayground from "./OnboardingFlowPlayground.svelte";
  import OnboardingStoryboardPlayground from "./OnboardingStoryboardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Flows/Onboarding",
    component: OnboardingFlowPlayground,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: { page: { url: new URL("https://app.reintersect.com/onboarding/you") } },
      },
    },
  });
</script>

<Story name="Founder, new workspace" args={{ scenario: "founder" }} />

<Story name="Joins by domain" args={{ scenario: "joiner" }} />

<Story asChild name="Storyboard">
  <OnboardingStoryboardPlayground />
</Story>
