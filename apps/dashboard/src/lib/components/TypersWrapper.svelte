<script lang="ts">
  import type { TypingIndicatorMember } from "./TypingIndicator.svelte";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { Separator } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";
  import { dev, wrapApollo } from "$lib/utils";
  import TypingIndicator from "./TypingIndicator.svelte";

  interface Props {
    typers?: string[];
    class?: string;
    containerClass?: string;
    separatorAfter?: boolean;
  }

  const { typers = [], class: className, containerClass, separatorAfter = false }: Props = $props();

  const membersQuery = useZeroQuery(() =>
    typers.length > 0 ? queries.people.typersMembers({ typers }) : undefined,
  );

  const members: TypingIndicatorMember[] = $derived(
    (membersQuery.current ?? [])
      .filter(({ id }) => typers.includes(id))
      .flatMap(({ id, user }) => {
        if (!user) return [];
        const { firstName, image, lastName } = user;
        return [
          {
            fullName: profileName({ firstName, lastName }),
            firstName: firstName ?? "",
            id,
            image: wrapApollo(image),
            initials: `${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`,
            lastName: lastName ?? "",
          },
        ];
      }),
  );

  const effectiveMembers: TypingIndicatorMember[] = $derived(
    members.length > 0 || !dev ? members : typingIndicatorDevTools.forcedMembers,
  );
</script>

<TypingIndicator members={effectiveMembers} class={className} {containerClass} />
{#if separatorAfter && effectiveMembers.length > 0}
  <Separator />
{/if}
