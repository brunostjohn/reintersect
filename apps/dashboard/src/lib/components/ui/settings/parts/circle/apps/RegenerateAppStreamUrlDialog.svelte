<script lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, buttonVariants, copyTextToClipboard } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { eq } from "$lib/effect";
  import { rotateAppStreamUrl } from "./appStreamApi";

  interface Props {
    open: boolean;
    slug: string;
    stream: Pick<AppStreamSettingsRowData, "id" | "name">;
    onOpenChange: (open: boolean) => void;
  }

  const { open, slug, stream, onOpenChange }: Props = $props();

  let copied = $state(false);

  const rotate = createMutation(() =>
    eq.mutationOptions({
      mutationFn: () => rotateAppStreamUrl({ slug, streamId: stream.id }),
    }),
  );

  watch(
    () => open,
    (isOpen) => {
      if (!isOpen) return;

      copied = false;
      rotate.reset();
    },
  );

  const copyUrl = async (url: string) => {
    try {
      await copyTextToClipboard(url);
      copied = true;
      toast.success(m.settings_circle_apps_url_copied());
    } catch {
      toast.error(m.settings_circle_apps_copy_url_failed());
    }
  };
</script>

<AlertDialog.Root {open} {onOpenChange}>
  <AlertDialog.Content escapeKeydownBehavior={rotate.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.settings_circle_apps_regenerate_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.settings_circle_apps_regenerate_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>

    {#if rotate.data !== undefined}
      {@const url = rotate.data}
      <div class="rounded-md border bg-muted/40 p-3">
        <code data-testid="app-stream-url" class="block break-all font-mono text-[13px]"
          >{url}</code
        >
      </div>
      <AlertDialog.Footer>
        <Button variant="outline" onclick={() => onOpenChange(false)}
          >{m.common_actions_done()}</Button
        >
        <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={() => copyUrl(url)}>
          {#if copied}
            <Check class="size-4" />
            {m.common_status_copied()}
          {:else}
            <Copy class="size-4" />
            {m.settings_circle_apps_copy_url()}
          {/if}
        </Button>
      </AlertDialog.Footer>
    {:else}
      {#if rotate.isError}
        <p class="text-sm text-destructive" role="alert">
          {m.settings_circle_apps_regenerate_failed()}
        </p>
      {/if}
      <AlertDialog.Footer>
        <AlertDialog.Cancel disabled={rotate.isPending}>
          {m.settings_circle_apps_regenerate_keep()}
        </AlertDialog.Cancel>
        <AlertDialog.Action
          class={buttonVariants({ variant: "destructive" })}
          disabled={rotate.isPending}
          onclick={() => rotate.mutate(undefined)}
        >
          {#if rotate.isPending}
            <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
            {m.settings_circle_apps_regenerating()}
          {:else}
            {m.settings_circle_apps_regenerate_url()}
          {/if}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    {/if}
  </AlertDialog.Content>
</AlertDialog.Root>
