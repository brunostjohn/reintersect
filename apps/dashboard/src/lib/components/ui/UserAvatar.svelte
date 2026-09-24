<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import AvatarWrapper from "./AvatarWrapper.svelte";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    sizes: string;
  }

  const { class: className, sizes, placeholderClass, imageClass }: Props = $props();

  const auth = useAuthContext();
  const memberQuery = useZeroQuery(() => queries.people.meMember());
</script>

<AvatarWrapper
  memberId={auth.memberId}
  user={memberQuery.current?.user ?? null}
  class={className}
  {sizes}
  {placeholderClass}
  {imageClass}
/>
