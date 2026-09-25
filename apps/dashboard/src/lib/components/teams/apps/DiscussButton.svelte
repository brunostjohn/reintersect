<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { Button, cn } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    postId: string;
    class?: string;
    alwaysVisible?: boolean;
  }

  const { postId, class: className, alwaysVisible = false }: Props = $props();

  const promote = useZeroMutation(() => ({
    mutator: mutators.post.promote,
    key: (args) => args.postId,
    errorMessage: m.circles_apps_discuss_failed(),
  }));

  const pending = $derived(promote.isPendingFor(postId));

  const handleClick = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;

    const createdAt = Date.now();
    void promote.mutate({
      postId,
      eventId: createUlid(createdAt),
      createdAt,
      subscriberId: createId(),
    });
  };
</script>

<Button
  variant="outline"
  size="sm"
  title={m.circles_apps_discuss_tooltip()}
  class={cn(
    "relative",
    !alwaysVisible &&
      "transition-[color,background-color,border-color,opacity] duration-150 ease-out focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:opacity-0",
    className,
  )}
  disabled={pending}
  aria-busy={pending}
  onclick={handleClick}
>
  <ArrowRight class={cn(pending && "invisible")} aria-hidden="true" />
  <span class={cn(pending && "invisible")}>{m.circles_apps_discuss_action()}</span>
  {#if pending}
    <LoaderCircle class="absolute animate-spin" aria-hidden="true" />
  {/if}
</Button>
