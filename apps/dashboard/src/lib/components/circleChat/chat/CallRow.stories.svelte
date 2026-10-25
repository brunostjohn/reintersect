<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect } from "storybook/test";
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
    callRow({ status: "live", title: null, minutes: 3, instant: true, inRoom: true }),
    callRow({ status: "scheduled", title: null, minutes: 8 }),
    callRow({ status: "scheduled", title: "Quick sync", minutes: 1, instant: true }),
    callRow({
      status: "ended",
      title: "Launch go/no-go",
      minutes: 300,
      headline: "Go for Tuesday; the demo cut ships at 1:25",
    }),
    callRow({
      status: "ended",
      title: "Room meeting with Acme",
      minutes: 60,
      headline: "Pilot starts in May if legal clears the data clause",
      unnamedVoices: 2,
    }),
    callRow({ status: "cancelled", title: "Investor update dry run", minutes: 4 }),
    callRow({ status: "cancelled", title: "Renewal walkthrough", minutes: 2, nobodyJoined: true }),
  ];

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const ENDED_ROOM_SORTING = callRow({
    status: "ended",
    title: "Room meeting with Acme",
    minutes: 60,
    headline: "Pilot starts in May if legal clears the data clause",
  });

  const evenPadding = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const card = canvasElement.querySelector("[data-chat-call] .rounded-xl");

    await expect(canvasElement.querySelector("[data-chat-call-detail]")).toBeNull();
    await expect(card).toBeTruthy();

    if (!(card instanceof HTMLElement)) return;

    const box = card.getBoundingClientRect();
    const lines = [...card.querySelectorAll("p")].map((line) => line.getBoundingClientRect());
    const first = lines.at(0);
    const last = lines.at(-1);

    await expect(first && last).toBeTruthy();
    await expect(Math.round(box.bottom - (last?.bottom ?? 0))).toBe(
      Math.round((first?.top ?? 0) - box.top),
    );
  };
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

<Story asChild name="Ended, voices still being sorted, dark" play={evenPadding}>
  <ChatStoryProvider theme="dark" width="main">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-2">
      <CallRow row={ENDED_ROOM_SORTING} />
    </div>
  </ChatStoryProvider>
</Story>

<Story asChild name="Voices need names, dark">
  <ChatStoryProvider theme="dark" width="main">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-2">
      <CallRow row={CALLS[5]} />
    </div>
  </ChatStoryProvider>
</Story>
