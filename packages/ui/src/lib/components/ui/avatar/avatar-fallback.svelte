<script lang="ts">
  import { Avatar as AvatarPrimitive } from "bits-ui";
  import { AVATAR_FALLBACK_CLASS } from "#lib/components/ui/avatar/avatarClasses.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: AvatarPrimitive.FallbackProps = $props();
</script>

<AvatarPrimitive.Fallback bind:ref class={cn(AVATAR_FALLBACK_CLASS, className)} {...restProps} />
