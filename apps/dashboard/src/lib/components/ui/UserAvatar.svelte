<script lang="ts">
  import { useAuthContext } from "$lib/components/authGuard/context";
  import AvatarWrapper from "./AvatarWrapper.svelte";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
  }

  const { class: className, placeholderClass, imageClass }: Props = $props();

  const auth = useAuthContext();
</script>

<AvatarWrapper memberId={auth.memberId} class={className} {placeholderClass} {imageClass} />
