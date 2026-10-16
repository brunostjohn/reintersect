<script lang="ts">
  import type { Person } from "@reintersect/tiptap/isomorphic/blockUi";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";
  import { useBlockUiAssetAdapter } from "#svelte/nodes/blockUi/data/assets.ts";
  import { useMember } from "./useMember.svelte.ts";

  interface Props {
    person: Person;
    class?: string;
  }

  const { person, class: className }: Props = $props();

  const assets = useBlockUiAssetAdapter();
  const member = useMember(() => person.memberId);

  const assetUrl = $derived(
    person.avatarAssetId === undefined ? undefined : assets?.imageUrl(person.avatarAssetId),
  );
</script>

<FacehashAvatar
  id={person.memberId ?? person.name}
  name={person.name}
  imageUrl={member.current?.imageUrl ?? assetUrl}
  srcset={member.current?.imageSrcset}
  class={cn("shrink-0 rounded-full", className)}
  aria-hidden="true"
/>
