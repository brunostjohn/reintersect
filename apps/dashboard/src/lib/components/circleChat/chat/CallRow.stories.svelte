<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallRow from "./CallRow.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { callRow } from "./chatStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Call row",
    component: CallRow,
    parameters: { layout: "fullscreen" },
  });

  const CALLS = [
    callRow({ status: "live", title: "Pricing page review", minutes: 12 }),
    callRow({ status: "scheduled", title: null, minutes: 8 }),
    callRow({ status: "scheduled", title: "Quick sync", minutes: 1, instant: true }),
    callRow({
      status: "ended",
      title: "Launch go/no-go",
      minutes: 300,
      headline: "Go for Tuesday; the demo cut ships at 1:25",
    }),
    callRow({ status: "cancelled", title: "Investor update dry run", minutes: 4 }),
    callRow({ status: "cancelled", title: "Renewal walkthrough", minutes: 2, nobodyJoined: true }),
  ];

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

{#snippet calls(theme: "dark" | "light", width: "main" | "narrow" = "main")}
  <ChatStoryProvider {theme} {width}>
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-2">
      {#each CALLS as row (row.entryId)}
        <CallRow {row} />
      {/each}
    </div>
  </ChatStoryProvider>
{/snippet}

<Story asChild name="Live, scheduled, ended, cancelled and nobody joined, dark">
  {@render calls("dark")}
</Story>

<Story asChild name="Live, scheduled, ended, cancelled and nobody joined, light">
  {@render calls("light")}
</Story>

<Story asChild name="Phone" globals={PHONE}>{@render calls("dark")}</Story>

<Story asChild name="Phone, light" globals={PHONE}>{@render calls("light")}</Story>

<Story asChild name="Narrow container, dark">{@render calls("dark", "narrow")}</Story>
