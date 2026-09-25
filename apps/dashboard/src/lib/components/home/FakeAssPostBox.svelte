<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
  <p class="text-muted-foreground">{m.home_post_box_prompt()}</p>
  <Button class="pointer-events-none ml-auto">{m.common_actions_post()}</Button>
</Button>
