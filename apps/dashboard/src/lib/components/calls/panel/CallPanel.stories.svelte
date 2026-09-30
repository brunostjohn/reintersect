<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    ECHO_FIXTURES,
    ECHO_LIST,
    ECHO_LIST_WITH_ROOM,
  } from "$lib/components/calls/echo/echoFixtures";
  import {
    AGENT_PARTICIPANT,
    GUEST_PARTICIPANT,
    makeParticipant,
    makeParticipants,
  } from "$lib/components/calls/stories/fixtures";
  import CallPanel from "./CallPanel.svelte";
  import CallPanelPlayground from "./CallPanelPlayground.svelte";
  import { PANEL_FLOOR_PX } from "./panelSizing";

  const participants = [...makeParticipants(4), GUEST_PARTICIPANT, AGENT_PARTICIPANT];
  const crowd = [
    ...makeParticipants(18).map((participant, index) => ({
      ...participant,
      camEnabled: index % 4 === 1,
    })),
    makeParticipant({
      identity: "member:long-name",
      name: "Maximiliana Wolfeschlegelsteinhausenbergerdorff",
    }),
    GUEST_PARTICIPANT,
    makeParticipant({
      identity: "guest:long-name",
      name: "Bartholomew from Northwind Logistics Procurement",
      kind: "guest",
      memberId: null,
      micEnabled: false,
    }),
  ];

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LARGE_PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const listening = { listener: "listening" as const, echoes: ECHO_LIST };
  const withRoom = { listener: "listening" as const, echoes: ECHO_LIST_WITH_ROOM };
  const quiet = { listener: "listening" as const, echoes: [ECHO_FIXTURES.commitment] };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call panel",
    component: CallPanel,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Chat">
  <CallPanelPlayground tab="chat" {participants} />
</Story>

<Story asChild name="Member tabs">
  <CallPanelPlayground tab="chat" context="populated" {participants} />
</Story>

<Story asChild name="Member tabs at the floor">
  <CallPanelPlayground
    tab="chat"
    context="populated"
    unseenEchoes={2}
    {participants}
    width={PANEL_FLOOR_PX}
  />
</Story>

<Story asChild name="Member tabs at page width">
  <CallPanelPlayground tab="chat" context="populated" {participants} width={1080} />
</Story>

<Story asChild name="Member tabs on a phone" globals={PHONE}>
  <CallPanelPlayground tab="chat" context="populated" {participants} width={320} drawer />
</Story>

<Story asChild name="Member tabs on a larger phone" globals={LARGE_PHONE}>
  <CallPanelPlayground tab="chat" context="populated" {participants} width={390} drawer />
</Story>

<Story asChild name="People">
  <CallPanelPlayground tab="people" {participants} pinnedIdentity="member:story-2" />
</Story>

<Story asChild name="People alone">
  <CallPanelPlayground tab="people" participants={makeParticipants(1)} />
</Story>

<Story asChild name="People crowded">
  <CallPanelPlayground tab="people" participants={crowd} pinnedIdentity="guest:long-name" />
</Story>

<Story asChild name="People empty">
  <CallPanelPlayground tab="people" participants={[]} />
</Story>

<Story asChild name="Chat at the floor">
  <CallPanelPlayground tab="chat" participants={crowd} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="People at the floor">
  <CallPanelPlayground
    tab="people"
    participants={crowd}
    pinnedIdentity="guest:long-name"
    width={PANEL_FLOOR_PX}
  />
</Story>

<Story asChild name="Guest viewer">
  <CallPanelPlayground tab="chat" viewer="guest" {participants} />
</Story>

<Story asChild name="Guest viewer people">
  <CallPanelPlayground tab="people" viewer="guest" {participants} />
</Story>

<Story asChild name="Guest viewer at the floor">
  <CallPanelPlayground tab="chat" viewer="guest" {participants} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="Guest viewer on a phone" globals={PHONE}>
  <CallPanelPlayground tab="chat" viewer="guest" {participants} width={320} drawer />
</Story>

<Story asChild name="Context">
  <CallPanelPlayground tab="context" context="populated" {participants} />
</Story>

<Story asChild name="Context loading">
  <CallPanelPlayground tab="context" context="loading" {participants} />
</Story>

<Story asChild name="Context couldn't load">
  <CallPanelPlayground tab="context" context="error" {participants} />
</Story>

<Story asChild name="Context empty">
  <CallPanelPlayground tab="context" context="empty" {participants} />
</Story>

<Story asChild name="Context without a last call">
  <CallPanelPlayground tab="context" context="withoutLastCall" {participants} />
</Story>

<Story asChild name="Context at the floor">
  <CallPanelPlayground tab="context" context="populated" {participants} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="Context on a phone" globals={PHONE}>
  <CallPanelPlayground tab="context" context="populated" {participants} width={320} drawer />
</Story>

<Story asChild name="Guest viewer has no context">
  <CallPanelPlayground tab="context" context="populated" viewer="guest" {participants} />
</Story>

<Story asChild name="Context now">
  <CallPanelPlayground tab="context" context="populated" live={listening} {participants} />
</Story>

<Story asChild name="Context now with who's missing and a guest">
  <CallPanelPlayground tab="context" context="populated" live={withRoom} {participants} />
</Story>

<Story asChild name="Context now empty">
  <CallPanelPlayground tab="context" context="empty" live={quiet} {participants} />
</Story>

<Story asChild name="Context unseen count">
  <CallPanelPlayground
    tab="chat"
    context="populated"
    live={listening}
    unseenEchoes={2}
    {participants}
  />
</Story>
