<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
  import SourcePickerStory from "./SourcePickerStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Source picker",
    component: SourcePickerStory,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: { page: { url: new URL("https://app.reintersect.com/onboarding/import") } },
      },
    },
  });

  const BOTH = ["slack", "discord"] as const;

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const ACTIVE_SLACK = storyImportRow({ wizardStep: "people" });

  const ACTIVE_DISCORD = storyImportRow({
    provider: "discord",
    wizardStep: "circles",
    sourceWorkspaceName: "Pixel Guild",
    sourceWorkspaceDomain: null,
    sourceEmailDomain: null,
    sourceWorkspaceIconUrl: null,
  });
</script>

<Story name="Both providers" args={{ providers: BOTH, current: null }} />

<Story name="Slack only" args={{ providers: ["slack"], current: null }} />

<Story name="Active Slack import" args={{ providers: BOTH, current: ACTIVE_SLACK }} />

<Story name="Active Discord import" args={{ providers: BOTH, current: ACTIVE_DISCORD }} />

<Story name="Loading" args={{ providers: BOTH }} />

<Story name="Import status unavailable" args={{ providers: BOTH, loadFailed: true }} />

<Story name="Opened from settings" args={{ providers: BOTH, current: null, fromSettings: true }} />

<Story name="Phone" args={{ providers: BOTH, current: null }} globals={phoneViewport} />

<Story
  name="Phone, active Discord import"
  args={{ providers: BOTH, current: ACTIVE_DISCORD }}
  globals={phoneViewport}
/>
