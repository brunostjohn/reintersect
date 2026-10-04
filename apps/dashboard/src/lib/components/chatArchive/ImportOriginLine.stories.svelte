<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportOriginLine from "./ImportOriginLine.svelte";

  interface StoryArgs {
    provider: ChatImportProvider;
    channelName: string;
    href: string;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Origin line",
    component: ImportOriginLine,
    render: template,
    args: {
      provider: "slack",
      channelName: "ext-reintersect",
      href: "/circles/engineering/slack#message-story",
    },
  });
</script>

{#snippet template(args: StoryArgs)}
  <div class="w-[40rem] max-w-full p-4">
    <ImportOriginLine provider={args.provider} channelName={args.channelName} href={args.href} />
  </div>
{/snippet}

<Story name="Populated" />

<Story
  name="Long channel name"
  args={{ channelName: "customer-escalations-enterprise-accounts-2026" }}
/>

<Story
  name="Discord"
  args={{
    provider: "discord",
    channelName: "help-forum",
    href: "/circles/engineering/discord#message-story",
  }}
/>

<Story asChild name="Phone width">
  <div class="w-[343px] p-4">
    <ImportOriginLine
      provider="slack"
      channelName="customer-escalations-enterprise-accounts-2026"
      href="/circles/engineering/slack#message-story"
    />
  </div>
</Story>

<Story asChild name="Discord phone width">
  <div class="w-[343px] p-4">
    <ImportOriginLine
      provider="discord"
      channelName="customer-escalations-enterprise-accounts-2026"
      href="/circles/engineering/discord#message-story"
    />
  </div>
</Story>
