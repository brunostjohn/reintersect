<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import UpcomingCallsPlayground from "./UpcomingCallsPlayground.svelte";
  import {
    manyUpcomingCalls,
    upcomingFixtures,
    upcomingMirrorFixtures,
    upcomingPairFixture,
    upcomingSharedCircle,
  } from "./upcomingFixtures";

  const storyNow = Date.now();
  const fixtures = upcomingFixtures(storyNow);
  const mirrorFixtures = upcomingMirrorFixtures(storyNow);
  const many = manyUpcomingCalls(storyNow);
  const mixed = [fixtures.later, fixtures.tomorrow, fixtures.live, fixtures.soon];
  const pairLater = upcomingPairFixture({ nowMs: storyNow, startsInMs: 3 * 60 * 60_000 });
  const pairSoon = upcomingPairFixture({
    nowMs: storyNow,
    startsInMs: 8 * 60_000,
    title: "Launch check-in",
  });
  const mirrors = [mirrorFixtures.later, mirrorFixtures.soon, mirrorFixtures.live];
  const sharedCircle = upcomingSharedCircle("active");
  const disconnectedProduct = {
    id: "team-product",
    connectPeer: {
      id: "peer-product",
      kind: "reintersect" as const,
      role: "peer" as const,
      status: "disconnected",
      displayName: "Northwind",
      avatarUrl: null,
      organizationId: null,
      statusReason: "disconnected_by_host",
      disconnectedAt: storyNow - 86_400_000,
      updatedAt: storyNow - 86_400_000,
      connection: { peers: [] },
    },
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Upcoming calls",
    component: UpcomingCallsPlayground,
  });
</script>

<Story name="Empty renders nothing" asChild>
  <UpcomingCallsPlayground />
</Story>

<Story name="Loading renders nothing" asChild>
  <UpcomingCallsPlayground calls={mixed} {mirrors} connected={[sharedCircle]} state="loading" />
</Story>

<Story name="Error renders nothing" asChild>
  <UpcomingCallsPlayground calls={mixed} {mirrors} connected={[sharedCircle]} state="error" />
</Story>

<Story name="Live only" asChild>
  <UpcomingCallsPlayground calls={[fixtures.live]} />
</Story>

<Story name="Mixed" asChild>
  <UpcomingCallsPlayground calls={mixed} />
</Story>

<Story name="With a planned call between two people" asChild>
  <UpcomingCallsPlayground calls={[...mixed, pairLater]} />
</Story>

<Story name="Only a call between two people, starting soon" asChild>
  <UpcomingCallsPlayground calls={[pairSoon]} />
</Story>

<Story
  name="Phone, call between two people"
  asChild
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  <UpcomingCallsPlayground calls={[pairSoon, fixtures.tomorrow]} />
</Story>

<Story
  name="Calls hosted by a connected workspace"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Pricing review with Rocicorp")).toBeTruthy();
    await expect(canvas.getAllByText("Rocicorp")).toHaveLength(3);
  }}
>
  <UpcomingCallsPlayground calls={mixed} {mirrors} connected={[sharedCircle]} />
</Story>

<Story name="Only calls hosted elsewhere" asChild>
  <UpcomingCallsPlayground {mirrors} connected={[sharedCircle]} />
</Story>

<Story
  name="Host left the connection leaves its calls out"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Import retries keep failing")).toBeTruthy();
    await expect(canvas.queryByText("Pricing review with Rocicorp")).toBeNull();
  }}
>
  <UpcomingCallsPlayground
    calls={[fixtures.live]}
    {mirrors}
    connected={[upcomingSharedCircle("disconnected")]}
  />
</Story>

<Story
  name="Read-only connected copy leaves its calls out"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Import retries keep failing")).toBeTruthy();
    await expect(canvas.queryByText("Pricing page before the beta opens")).toBeNull();
    await expect(canvas.queryByText("Onboarding checklist rollout")).toBeNull();
  }}
>
  <UpcomingCallsPlayground calls={mixed} connected={[disconnectedProduct]} />
</Story>

<Story name="Only read-only connected copies renders nothing" asChild>
  <UpcomingCallsPlayground
    calls={[fixtures.soon, fixtures.tomorrow]}
    connected={[disconnectedProduct]}
  />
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
  name="Phone, hosted elsewhere"
  asChild
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  <UpcomingCallsPlayground calls={mixed} {mirrors} connected={[sharedCircle]} />
</Story>

<Story
  name="Phone, expanded"
  asChild
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
  play={async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^See \d+ more$/ }));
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
