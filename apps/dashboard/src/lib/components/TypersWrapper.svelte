<script lang="ts">
  import type { TypingIndicatorAgent, TypingIndicatorMember } from "./TypingIndicator.svelte";
  import { m } from "@reintersect/copy/messages";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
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
    inPlace?: boolean;
  }

  const { typers = [], class: className, containerClass, inPlace = false }: Props = $props();

  const activeTyperIds = $derived(
    dev && typers.length === 0 ? typingIndicatorDevTools.forcedMemberIds : typers,
  );

  const memberTyperIds = $derived(activeTyperIds.filter((id) => id !== CIRCLE_AGENT_ACTOR_ID));
  const agentTyping = $derived(activeTyperIds.includes(CIRCLE_AGENT_ACTOR_ID));
  const agent = $derived<TypingIndicatorAgent>({
    kind: "agent",
    id: CIRCLE_AGENT_ACTOR_ID,
    firstName: m.common_labels_reintersect(),
    fullName: m.common_labels_reintersect(),
    lastName: "",
  });

  const membersQuery = useZeroQuery(() =>
    memberTyperIds.length > 0
      ? queries.people.typersMembers({ typers: memberTyperIds })
      : undefined,
  );

  let members = $state<TypingIndicatorMember[]>([]);
  const loadedMembers: TypingIndicatorMember[] = $derived(
    (membersQuery.current ?? []).flatMap(({ id, user }) => {
      if (!user) return [];
      const { firstName, image, imageTransformedAt, lastName } = user;
      return [
        {
          kind: "member" as const,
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
      () => memberTyperIds,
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

  const typingMembers = $derived(agentTyping ? [...members, agent] : members);
</script>

<TypingIndicator members={typingMembers} class={className} {containerClass} {inPlace} />
