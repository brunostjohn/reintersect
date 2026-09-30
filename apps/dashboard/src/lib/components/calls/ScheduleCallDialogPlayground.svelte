<script lang="ts">
  import type { CircleRelationshipsSource } from "$lib/components/calls/relationships/types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import ScheduleCallDialog from "./ScheduleCallDialog.svelte";

  interface Props {
    submitting?: boolean;
    relationships?: CircleRelationshipsSource;
  }

  const { submitting = false, relationships }: Props = $props();

  const people = [
    { id: "member-sam", firstName: "Sam", lastName: "Okafor" },
    { id: "member-noor", firstName: "Noor", lastName: "Haddad" },
    { id: "member-lena", firstName: "Lena", lastName: "Fischer" },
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

  setIsPhoneContext();
  setCallsStoryZero({
    mutations: () => (submitting ? "hang" : "succeed"),
    views: (queryName) => {
      if (queryName === "orgs.orgMembers") return orgMembers;
      if (queryName === "circles.members") return circleMembers;
      if (queryName === "posts.reference")
        return {
          id: "post-1",
          title: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Pricing page before the beta opens" }],
              },
            ],
          },
        };

      return undefined;
    },
  });

  const queryClient = new QueryClient();

  let open = $state(true);
</script>

<QueryClientProvider client={queryClient}>
  <ScheduleCallDialog
    bind:open
    postId="post-1"
    teamId="team-1"
    teamSlug="product"
    {relationships}
  />
</QueryClientProvider>
