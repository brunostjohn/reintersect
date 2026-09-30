<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import UpcomingCallsPlayground from "./UpcomingCallsPlayground.svelte";
  import { manyUpcomingCalls, upcomingFixtures } from "./upcomingFixtures";

  const storyNow = Date.now();
  const fixtures = upcomingFixtures(storyNow);
  const many = manyUpcomingCalls(storyNow);
  const mixed = [fixtures.later, fixtures.tomorrow, fixtures.live, fixtures.soon];

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Upcoming calls",
    component: UpcomingCallsPlayground,
  });
</script>

<Story name="Empty renders nothing" asChild>
  <UpcomingCallsPlayground />
</Story>

<Story name="Live only" asChild>
  <UpcomingCallsPlayground calls={[fixtures.live]} />
</Story>

<Story name="Mixed" asChild>
  <UpcomingCallsPlayground calls={mixed} />
</Story>

<Story name="Many calls" asChild>
  <UpcomingCallsPlayground calls={many} />
</Story>

<Story name="Many calls, narrow container" asChild>
  <UpcomingCallsPlayground calls={many} width={640} />
</Story>

<Story name="Phone" asChild globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  <UpcomingCallsPlayground calls={many} />
</Story>

<Story
  name="Phone, expanded"
  asChild
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
  play={async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /more calls/ }));
  }}
>
  <UpcomingCallsPlayground calls={many} />
</Story>

<Story
  name="Phone, three calls"
  asChild
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  <UpcomingCallsPlayground calls={[fixtures.live, fixtures.soon, fixtures.tomorrow]} />
</Story>
