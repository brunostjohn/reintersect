<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { composerState } from "$lib/components/composer";
  import { UserAvatar } from "$lib/components/ui";

  const openComposer = () => {
    composerState.openFrom({ entrypoint: "home_post_box" });
  };
</script>

<Button
  variant="outline"
  class="flex h-fit w-full items-center justify-start gap-2 rounded-lg p-4"
  onclick={openComposer}
>
  <UserAvatar sizes="40px" />
  <p class="text-muted-foreground">What do you want to talk about?</p>
  <Button class="pointer-events-none ml-auto">Post</Button>
</Button>
