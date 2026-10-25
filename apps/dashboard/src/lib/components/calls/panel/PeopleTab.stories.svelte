<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import {
    STORY_ALEX_IDENTITY,
    STORY_CALL_RELATIONSHIPS,
    STORY_NO_RELATIONSHIPS,
  } from "$lib/components/calls/relationships/relationshipFixtures";
  import {
    AGENT_PARTICIPANT,
    EXTERNAL_PARTICIPANT,
    GUEST_PARTICIPANT,
    makeParticipant,
    makeParticipants,
  } from "$lib/components/calls/stories/fixtures";
  import {
    ROOM_SELF,
    ROOM_VOICES_ONE_PERSON_TWICE,
    ROOM_VOICES_WITH_SUGGESTION,
  } from "$lib/components/calls/stories/roomFixtures";
  import PeopleTab from "./PeopleTab.svelte";
  import PeopleTabPlayground from "./PeopleTabPlayground.svelte";

  const participants = [...makeParticipants(3), GUEST_PARTICIPANT, AGENT_PARTICIPANT];

  const ALEX = makeParticipant({
    identity: STORY_ALEX_IDENTITY,
    name: "Alex Kim",
    kind: "guest",
    memberId: null,
  });

  const withAlex = [...makeParticipants(3), ALEX, GUEST_PARTICIPANT, AGENT_PARTICIPANT];

  const withConnected = [...makeParticipants(2), EXTERNAL_PARTICIPANT, GUEST_PARTICIPANT];

  const fromConnected = [
    { ...EXTERNAL_PARTICIPANT, name: "Dana Okafor", isLocal: true },
    makeParticipant({ identity: "member:story-1", name: "Grace Hopper · Northwind" }),
    makeParticipant({ identity: "member:story-2", name: "Alan Turing · Northwind" }),
    GUEST_PARTICIPANT,
  ];

  const openAlex = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Alex Kim details" }),
    );
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/People tab",
    component: PeopleTab,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="With memory">
  <PeopleTabPlayground {participants} memory="facts" />
</Story>

<Story asChild name="Still loading">
  <PeopleTabPlayground {participants} memory="loading" />
</Story>

<Story asChild name="Couldn't load">
  <PeopleTabPlayground {participants} memory="error" />
</Story>

<Story asChild name="Nobody has facts">
  <PeopleTabPlayground {participants} memory="noFacts" />
</Story>

<Story asChild name="Local time only">
  <PeopleTabPlayground {participants} memory="localTimeOnly" />
</Story>

<Story asChild name="Guest viewer">
  <PeopleTabPlayground {participants} memory="facts" viewer="guest" />
</Story>

<Story asChild name="Phone" globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  <PeopleTabPlayground {participants} memory="facts" width={320} />
</Story>

<Story asChild name="Guest card" play={openAlex}>
  <PeopleTabPlayground participants={withAlex} relationships={STORY_CALL_RELATIONSHIPS} />
</Story>

<Story
  asChild
  name="Guest card on a phone"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
  play={openAlex}
>
  <PeopleTabPlayground
    participants={withAlex}
    relationships={STORY_CALL_RELATIONSHIPS}
    width={320}
  />
</Story>

<Story asChild name="Guest the circle has not met">
  <PeopleTabPlayground participants={withAlex} relationships={STORY_NO_RELATIONSHIPS} />
</Story>

<Story asChild name="Guest card still loading">
  <PeopleTabPlayground participants={withAlex} relationships="loading" />
</Story>

<Story asChild name="Guest viewer sees no guest card">
  <PeopleTabPlayground
    participants={withAlex}
    relationships={STORY_CALL_RELATIONSHIPS}
    viewer="guest"
  />
</Story>

<Story asChild name="With someone from a connected workspace">
  <PeopleTabPlayground participants={withConnected} memory="noFacts" />
</Story>

<Story asChild name="Viewed from the connected workspace">
  <PeopleTabPlayground participants={fromConnected} viewer="external" memory="noFacts" />
</Story>

<Story asChild name="Room device with its voices">
  <PeopleTabPlayground
    participants={[{ ...ROOM_SELF, isLocal: false }, ...makeParticipants(2)]}
    voices={ROOM_VOICES_WITH_SUGGESTION}
  />
</Story>

<Story asChild name="Room device with one person on two voices">
  <PeopleTabPlayground
    participants={[{ ...ROOM_SELF, isLocal: false }, ...makeParticipants(2)]}
    voices={ROOM_VOICES_ONE_PERSON_TWICE}
  />
</Story>
