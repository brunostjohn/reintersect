<script lang="ts">
  import type { TypingIndicatorMember } from "./TypingIndicator.svelte";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { Separator } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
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

  const activeTyperIds = $derived(
    dev && typers.length === 0 ? typingIndicatorDevTools.forcedMemberIds : typers,
  );

  const membersQuery = useZeroQuery(() =>
    activeTyperIds.length > 0
      ? queries.people.typersMembers({ typers: activeTyperIds })
      : undefined,
  );

  let members = $state<TypingIndicatorMember[]>([]);
  const loadedMembers: TypingIndicatorMember[] = $derived(
    (membersQuery.current ?? []).flatMap(({ id, user }) => {
      if (!user) return [];
      const { firstName, image, imageTransformedAt, lastName } = user;
      return [
        {
          fullName: profileName({ firstName, lastName }),
          firstName: firstName ?? "",
          id,
          image: wrapApollo(image),
          imageSrcset: buildAvatarSrcset({ image, imageTransformedAt }),
          lastName: lastName ?? "",
        },
      ];
    }),
  );

  watch.pre(
    [
      () => activeTyperIds,
      () => loadedMembers,
      () => membersQuery.complete,
      () => membersQuery.stale,
    ],
    ([activeIds, incoming, complete, stale]) => {
      const previous = complete && !stale ? [] : members;
      members = activeIds.flatMap((id) => {
        const member =
          incoming.find((profile) => profile.id === id) ??
          previous.find((profile) => profile.id === id);
        return member ? [member] : [];
      });
    },
  );
</script>

<TypingIndicator {members} class={className} {containerClass} />
{#if separatorAfter && members.length > 0}
  <Separator />
{/if}
