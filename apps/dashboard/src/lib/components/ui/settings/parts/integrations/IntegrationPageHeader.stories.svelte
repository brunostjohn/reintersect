<script module lang="ts">
  import { Button } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import GranolaIcon from "$lib/components/ui/settings/parts/organisation/integrations/GranolaIcon.svelte";
  import LinearIcon from "$lib/components/ui/settings/parts/organisation/integrations/LinearIcon.svelte";
  import IntegrationPageHeader from "./IntegrationPageHeader.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Integration page header",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
  const NARROW = "mx-auto w-full max-w-xs";
  const CTA_CLASS = "bg-brand-600 text-white hover:bg-brand-700";

  const LONG_FACTS =
    "Connected as reintersect-engineering-platform-integrations by Bruno St John since 21 Sept 2026";
</script>

{#snippet connect()}
  <Button class={CTA_CLASS}>Connect</Button>
{/snippet}

{#snippet reconnect()}
  <Button class={CTA_CLASS}>Reconnect</Button>
{/snippet}

<Story name="Connected">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationPageHeader
        icon={GithubIcon}
        title="GitHub"
        facts="Connected as reintersect by Bruno St John since 21 Sept 2026"
        tone="live"
      />
    </div>
  </div>
</Story>

<Story name="Access lost">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationPageHeader
        icon={LinearIcon}
        title="Linear"
        facts="Reintersect lost access on 20 Sept 2026"
        tone="failed"
        action={reconnect}
      />
    </div>
  </div>
</Story>

<Story name="Not connected">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationPageHeader
        icon={GranolaIcon}
        title="Granola"
        facts="Not connected to the workspace"
        tone="neutral"
        action={connect}
      />
    </div>
  </div>
</Story>

<Story name="In a circle">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationPageHeader icon={GithubIcon} title="GitHub" facts="In Engineering" tone="live" />
    </div>
  </div>
</Story>

<Story name="Long facts truncate">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationPageHeader
        icon={GithubIcon}
        title="GitHub"
        facts={LONG_FACTS}
        tone="live"
        action={reconnect}
      />
    </div>
  </div>
</Story>

<Story name="Narrow column">
  <div class={FRAME}>
    <div class={NARROW}>
      <IntegrationPageHeader
        icon={GranolaIcon}
        title="Granola"
        facts="Not connected to the workspace"
        tone="neutral"
        action={connect}
      />
    </div>
  </div>
</Story>
