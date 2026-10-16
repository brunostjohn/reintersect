<script module lang="ts">
  import CircleOff from "@lucide/svelte/icons/circle-off";
  import ShieldAlert from "@lucide/svelte/icons/shield-alert";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import IntegrationNotice from "./IntegrationNotice.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Notice",
  });
</script>

{#snippet reviewAction()}
  <a
    href="/apps/install?reconsent=install-hubble"
    class="inline-flex h-8 items-center rounded-full bg-brand-600 px-3 text-[13px] font-medium text-white hover:bg-brand-700"
  >
    Review access
  </a>
{/snippet}

<Story name="Warning with an action">
  <div class="mx-auto max-w-[704px] p-6">
    <IntegrationNotice
      icon={ShieldAlert}
      tone="warning"
      title="A new version of Hubble asks for more access"
      body="Hubble keeps running on the version you approved until you review what changed."
      action={reviewAction}
    />
  </div>
</Story>

<Story name="Neutral">
  <div class="mx-auto max-w-[704px] p-6">
    <IntegrationNotice
      icon={CircleOff}
      title="This server is off"
      body="Agents can't use any of its tools until you turn it back on."
    />
  </div>
</Story>

<Story name="Narrow">
  <div class="max-w-[360px] p-4">
    <IntegrationNotice
      icon={ShieldAlert}
      tone="warning"
      title="A new version of Hubble asks for more access"
      body="Hubble keeps running on the version you approved until you review what changed."
      action={reviewAction}
    />
  </div>
</Story>
