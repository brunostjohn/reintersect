<script lang="ts">
  import type { ReferenceChipIconProps } from "./types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import UserRound from "@lucide/svelte/icons/user-round";
  import Users from "@lucide/svelte/icons/users";

  const { attrs }: ReferenceChipIconProps = $props();

  const ICONS: Partial<Record<string, typeof MessageSquare>> = {
    story: BookOpenText,
    person: UserRound,
    circle: Users,
  };

  const Icon = $derived(
    ICONS[attrs.identifier.slice(0, attrs.identifier.indexOf(":"))] ?? MessageSquare,
  );
</script>

<Icon />
