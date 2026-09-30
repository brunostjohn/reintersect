<script lang="ts">
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { callFixture, callParticipantFixture } from "$lib/components/calls/block/callFixtures";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import PeopleTab from "$lib/components/calls/panel/PeopleTab.svelte";
  import { providePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import { makeParticipants } from "$lib/components/calls/stories/fixtures";
  import InviteToCallDialog from "./InviteToCallDialog.svelte";

  interface Props {
    status?: "live" | "scheduled";
    sending?: boolean;
    surface?: "dialog" | "people";
  }

  const { status = "live", sending = false, surface = "dialog" }: Props = $props();

  const people = [
    { id: "member-sam", firstName: "Sam", lastName: "Okafor" },
    { id: "member-noor", firstName: "Noor", lastName: "Haddad" },
    { id: "member-lena", firstName: "Lena", lastName: "Fischer" },
    { id: "member-ada", firstName: "Ada", lastName: "Lovelace" },
  ];

  const orgMembers = people.map(({ id, firstName, lastName }) => ({
    id,
    userId: `user-${id}`,
    user: {
      id: `user-${id}`,
      firstName,
      lastName,
      name: `${firstName} ${lastName}`,
      email: `${firstName.toLowerCase()}@example.com`,
      image: null,
    },
  }));

  const circleMembers = people.map(({ id }) => ({ id: `team-${id}`, memberId: id }));

  const call = $derived(
    callFixture({
      status,
      participants: [callParticipantFixture({ firstName: "Ada", present: true })],
      invites: [{ email: "already@example.com" }, { email: "priya@example.com" }] as never,
    }),
  );

  setIsPhoneContext();
  setCallsStoryZero({
    calls: () => [call],
    mutations: () => (sending ? "hang" : "succeed"),
    views: (queryName) => {
      if (queryName === "orgs.orgMembers") return orgMembers;
      if (queryName === "circles.members") return circleMembers;

      return undefined;
    },
  });

  const calls = providePostCallsState(() => ({
    postId: "post-1",
    teamId: "team-1",
    teamSlug: "product",
  }));

  let open = $state(untrack(() => surface === "dialog"));
</script>

{#if surface === "people"}
  <Tooltip.Provider>
    <div class="w-80 rounded-lg border border-border/70 bg-background">
      <PeopleTab
        participants={makeParticipants(3)}
        pinnedIdentity={null}
        presenterIdentity={null}
        onPin={() => undefined}
        viewer="member"
      />
    </div>
  </Tooltip.Provider>
{:else}
  <InviteToCallDialog bind:open {call} {calls} />
{/if}
