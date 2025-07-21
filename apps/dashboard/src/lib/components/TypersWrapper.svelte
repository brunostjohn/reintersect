<script lang="ts">
  import { Typers } from "@reintersect/ui";
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createQuery } from "@tanstack/svelte-query";

  interface Props {
    typers?: string[];
    class?: string;
  }

  const { typers = [], class: className }: Props = $props();

  const membersOptions = $derived(
    queries.member.batch.get.queryOptions({
      query: { ids: typers },
    })
  );
  const membersQuery = createQuery(reactiveQueryArgs(() => membersOptions));

  // const members = $derived.by(() => {
  //   const data = $membersQuery.data;
  //   return data ? Object.values(data) : [];
  // });
  const members = [
    {
      id: "cmdcyadi00003slmy94gclyin",
      firstName: "John",
      lastName: "Doe",
      image: "https://avatar.vercel.sh/john.doe",
    },
  ];
</script>

<Typers {members} class={className} />
