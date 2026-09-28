<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackOriginLine from "./SlackOriginLine.svelte";

  interface StoryArgs {
    channelName: string;
    href: string;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Origin line",
    component: SlackOriginLine,
    render: template,
    args: { channelName: "ext-reintersect", href: "/circles/engineering/slack#message-story" },
  });
</script>

{#snippet template(args: StoryArgs)}
  <div class="w-[40rem] max-w-full p-4">
    <SlackOriginLine channelName={args.channelName} href={args.href} />
  </div>
{/snippet}

<Story name="Populated" />

<Story
  name="Long channel name"
  args={{ channelName: "customer-escalations-enterprise-accounts-2026" }}
/>

<Story asChild name="Phone width">
  <div class="w-[343px] p-4">
    <SlackOriginLine
      channelName="customer-escalations-enterprise-accounts-2026"
      href="/circles/engineering/slack#message-story"
    />
  </div>
</Story>
