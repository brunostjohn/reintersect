<script lang="ts">
  import { Avatar as AvatarPrimitive } from "bits-ui";
  import { AVATAR_ROOT_CLASS } from "#lib/components/ui/avatar/avatarClasses.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: AvatarPrimitive.RootProps = $props();
</script>

<AvatarPrimitive.Root bind:ref class={cn(AVATAR_ROOT_CLASS, className)} {...restProps} />
