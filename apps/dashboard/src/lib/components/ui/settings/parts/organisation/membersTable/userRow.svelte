<script lang="ts">
  import { Avatar } from "@reintersect/ui";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
  }

  const { firstName, lastName, image }: Props = $props();
</script>

<div class="flex items-center gap-2">
  <Avatar.Root class="h-6 w-6">
    <Avatar.Fallback class="text-[0.5rem]"
      >{firstName.charAt(0).toUpperCase()}{lastName.charAt(1).toUpperCase()}</Avatar.Fallback
    >
    <Avatar.Image src={image} />
  </Avatar.Root>
  <p class="text-sm font-medium">{firstName} {lastName}</p>
</div>
