<script>
  import { Button } from "@reintersect/ui";
  import { composerState } from "$lib/components/composer";
  import { UserAvatar } from "$lib/components/ui";
</script>

<Button
  variant="outline"
  class="flex h-fit w-full items-center justify-start gap-2 rounded-lg p-4"
  onclick={() => (composerState.open = true)}
>
  <UserAvatar />
  <p class="text-muted-foreground">What do you want to talk about?</p>
  <Button class="pointer-events-none ml-auto">Post</Button>
</Button>
