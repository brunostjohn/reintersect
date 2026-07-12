<script lang="ts">
  import type { TypingIndicatorMember } from "./TypingIndicator.svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";
  import TypingIndicator from "./TypingIndicator.svelte";

  interface Props {
    typers?: string[];
    class?: string;
    containerClass?: string;
  }

  const { typers = [], class: className, containerClass }: Props = $props();

  const membersQuery = useZeroQuery(() => queries.people.typersMembers({ typers }));

  const members: TypingIndicatorMember[] = $derived(
    (membersQuery.current ?? [])
      .filter(({ id }) => typers.includes(id))
      .flatMap(({ id, user }) => {
        if (!user) return [];
        const { firstName, image, lastName } = user;
        return [
          {
            fullName: `${firstName ?? ""} ${lastName ?? ""}`.trim(),
            firstName: firstName ?? "",
            id,
            image: wrapApollo(image),
            initials: `${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`,
            lastName: lastName ?? "",
          },
        ];
      }),
  );
</script>

<TypingIndicator {members} class={className} {containerClass} />
