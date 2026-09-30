<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import {
    NORTHWIND,
    NORTHWIND_HISTORY_ONLY,
    NORTHWIND_OVERDUE,
  } from "$lib/components/calls/relationships/relationshipFixtures";
  import { LIVE_FIXTURES } from "$lib/components/calls/stage/live/catchUpFixtures";
  import DoorwayCatchUp from "./DoorwayCatchUp.svelte";
  import DoorwayCatchUpPlayground from "./DoorwayCatchUpPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Doorway catch-up",
    component: DoorwayCatchUp,
    parameters: { layout: "fullscreen" },
  });

  const known = (relationship: typeof NORTHWIND) => ({
    relationships: [relationship],
    guests: [],
  });

  const openMore = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const more = await within(canvasElement).findByRole(
      "button",
      { name: /See 3 more/u },
      { timeout: 3000 },
    );

    await userEvent.click(more);
    await within(canvasElement.ownerDocument.body).findByRole("dialog", {}, { timeout: 3000 });
  };
</script>

<Story asChild name="Headline only">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.headlineOnly} />
</Story>

<Story asChild name="One line">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.oneLine} />
</Story>

<Story asChild name="Three lines">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.threeLines} />
</Story>

<Story asChild name="Five lines">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.fiveLines} />
</Story>

<Story asChild name="Note for you">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.noteForYou} />
</Story>

<Story asChild name="Still open count only">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.stillOpenOnly} />
</Story>

<Story asChild name="Five lines and the still open count">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.fiveLinesStillOpen} />
</Story>

<Story asChild name="Beside a failed join">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.fiveLinesStillOpen} joinFailed />
</Story>

<Story asChild name="Everything covered renders nothing">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.allCovered} />
</Story>

<Story asChild name="Nothing to catch up on renders nothing">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.nothingMissed} />
</Story>

<Story asChild name="Not listening renders nothing">
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.notListened} />
</Story>

<Story asChild name="Loading renders nothing">
  <DoorwayCatchUpPlayground live="loading" />
</Story>

<Story asChild name="Phone headline only" globals={PHONE}>
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.headlineOnly} />
</Story>

<Story asChild name="Phone with three lines" globals={PHONE}>
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.threeLines} />
</Story>

<Story asChild name="Phone" globals={PHONE}>
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.fiveLines} />
</Story>

<Story asChild name="Phone with the still open count" globals={PHONE}>
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.fiveLinesStillOpen} />
</Story>

<Story asChild name="Phone with everything open in the drawer" globals={PHONE} play={openMore}>
  <DoorwayCatchUpPlayground live={LIVE_FIXTURES.fiveLinesStillOpen} />
</Story>

<Story asChild name="Before the call, a known company">
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.nothingMissed}
    catchUp={false}
    relationships={known(NORTHWIND)}
  />
</Story>

<Story asChild name="Before the call, they owe you something overdue">
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.nothingMissed}
    catchUp={false}
    relationships={known(NORTHWIND_OVERDUE)}
  />
</Story>

<Story asChild name="Before the call, only the last call">
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.nothingMissed}
    catchUp={false}
    relationships={known(NORTHWIND_HISTORY_ONLY)}
  />
</Story>

<Story asChild name="Catch-up and a known company">
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.threeLines}
    relationships={known(NORTHWIND_OVERDUE)}
  />
</Story>

<Story asChild name="Unknown guests render nothing extra">
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.nothingMissed}
    catchUp={false}
    relationships={{ relationships: [], guests: [] }}
  />
</Story>

<Story asChild name="Phone, a known company" globals={PHONE}>
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.nothingMissed}
    catchUp={false}
    relationships={known(NORTHWIND_OVERDUE)}
  />
</Story>

<Story asChild name="Phone, catch-up and a known company" globals={PHONE}>
  <DoorwayCatchUpPlayground
    live={LIVE_FIXTURES.threeLines}
    relationships={known(NORTHWIND_OVERDUE)}
  />
</Story>
