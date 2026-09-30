<script module lang="ts">
  import type { CallRelationship, CircleRelationshipsSource } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { NORTHWIND, NORTHWIND_HISTORY_ONLY, NORTHWIND_OVERDUE } from "./relationshipFixtures";
  import ScheduleGuestHistory from "./ScheduleGuestHistory.svelte";
  import ScheduleGuestHistoryPlayground from "./ScheduleGuestHistoryPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Relationships/Schedule guest line",
    component: ScheduleGuestHistory,
  });

  const knows =
    (...relationships: CallRelationship[]): CircleRelationshipsSource =>
    () =>
      Promise.resolve({ relationships });

  const pending: CircleRelationshipsSource = () => new Promise(() => undefined);

  const failing: CircleRelationshipsSource = () => Promise.reject(new Error("unavailable"));

  const ALEX = ["alex@northwind.example"];

  const MIXED = ["priya@elsewhere.example", "alex@northwind.example"];
</script>

<Story name="Known contact" asChild>
  <ScheduleGuestHistoryPlayground source={knows(NORTHWIND)} emails={ALEX} />
</Story>

<Story name="Known contact, overdue" asChild>
  <ScheduleGuestHistoryPlayground source={knows(NORTHWIND_OVERDUE)} emails={ALEX} />
</Story>

<Story name="Known contact, nothing owed" asChild>
  <ScheduleGuestHistoryPlayground source={knows(NORTHWIND_HISTORY_ONLY)} emails={ALEX} />
</Story>

<Story name="Known and unknown guests" asChild>
  <ScheduleGuestHistoryPlayground source={knows(NORTHWIND_OVERDUE)} emails={MIXED} />
</Story>

<Story name="Unknown email renders nothing" asChild>
  <ScheduleGuestHistoryPlayground source={knows(NORTHWIND)} emails={["priya@elsewhere.example"]} />
</Story>

<Story name="Loading renders nothing" asChild>
  <ScheduleGuestHistoryPlayground source={pending} emails={ALEX} />
</Story>

<Story name="Error renders nothing" asChild>
  <ScheduleGuestHistoryPlayground source={failing} emails={ALEX} />
</Story>
