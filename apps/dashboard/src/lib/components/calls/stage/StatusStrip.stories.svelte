<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_GUEST_META, STORY_META } from "$lib/components/calls/stories/fixtures";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import StatusStrip from "./StatusStrip.svelte";

  const JOINED_AT_MS = Date.now() - 754_000;
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const PRESENCE = "Grace and 2 others are in";
  const LONG_TITLE = "Pricing page before the beta opens, plus the onboarding email sequence";
  const TITLED_META = {
    ...STORY_GUEST_META,
    conversationTitle: "Northwind onboarding",
    subtitle: STORY_GUEST_META.conversationTitle,
  };
  const LONG_TITLED_META = { ...TITLED_META, conversationTitle: LONG_TITLE };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Status strip",
    component: StatusStrip,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet presence()}
  <p class="shrink-0 text-muted-foreground">{PRESENCE}</p>
{/snippet}

{#snippet wordmark()}
  <div class="flex shrink-0 items-center">
    <LogoOnly class="h-7 w-fit text-foreground @xl/strip:hidden" />
    <LogoWithText class="hidden h-5 w-fit text-foreground @xl/strip:block" />
  </div>
{/snippet}

<Story asChild name="In call">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={JOINED_AT_MS} />
  </CallStoryFrame>
</Story>

<Story asChild name="Joining">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={null} />
  </CallStoryFrame>
</Story>

<Story asChild name="With a call title">
  <CallStoryFrame class="p-3">
    <StatusStrip
      meta={{
        ...STORY_META,
        conversationTitle: "Weekly pricing sync",
        subtitle: STORY_META.conversationTitle,
      }}
      joinedAtMs={JOINED_AT_MS}
    />
  </CallStoryFrame>
</Story>

<Story asChild name="One item that is not the title">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={null} showTitle={false} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Two items">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={null} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Three items">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={null} leading={wordmark} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Three items with a long title">
  <CallStoryFrame class="p-3">
    <StatusStrip
      meta={{ ...STORY_META, conversationTitle: LONG_TITLE }}
      joinedAtMs={null}
      leading={wordmark}
      trailing={presence}
    />
  </CallStoryFrame>
</Story>

<Story asChild name="Three items with a call title">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={TITLED_META} joinedAtMs={null} leading={wordmark} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Three items with a long call title">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={LONG_TITLED_META} joinedAtMs={null} leading={wordmark} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Two items with a call title">
  <CallStoryFrame class="p-3">
    <StatusStrip meta={TITLED_META} joinedAtMs={null} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Phone in call" globals={PHONE}>
  <CallStoryFrame class="p-2">
    <StatusStrip meta={STORY_META} joinedAtMs={JOINED_AT_MS} />
  </CallStoryFrame>
</Story>

<Story asChild name="Long title" globals={PHONE}>
  <CallStoryFrame class="p-2">
    <StatusStrip
      meta={{ ...STORY_META, conversationTitle: LONG_TITLE }}
      joinedAtMs={JOINED_AT_MS}
    />
  </CallStoryFrame>
</Story>

<Story asChild name="Phone two items" globals={PHONE}>
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={null} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Phone three items" globals={PHONE}>
  <CallStoryFrame class="p-3">
    <StatusStrip meta={STORY_META} joinedAtMs={null} leading={wordmark} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Phone three items with a call title" globals={PHONE}>
  <CallStoryFrame class="p-3">
    <StatusStrip meta={TITLED_META} joinedAtMs={null} leading={wordmark} trailing={presence} />
  </CallStoryFrame>
</Story>

<Story asChild name="Phone three items with a long call title" globals={PHONE}>
  <CallStoryFrame class="p-3">
    <StatusStrip meta={LONG_TITLED_META} joinedAtMs={null} leading={wordmark} trailing={presence} />
  </CallStoryFrame>
</Story>
