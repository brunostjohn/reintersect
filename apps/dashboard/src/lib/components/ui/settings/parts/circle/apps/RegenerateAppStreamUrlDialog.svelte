<script lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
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
      toast.success("URL copied");
    } catch {
      toast.error("Couldn't copy the URL");
    }
  };
</script>

<AlertDialog.Root {open} {onOpenChange}>
  <AlertDialog.Content escapeKeydownBehavior={rotate.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>Regenerate URL?</AlertDialog.Title>
      <AlertDialog.Description>
        The current URL stops working right away. Paste the new one wherever the old one was.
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
        <Button variant="outline" onclick={() => onOpenChange(false)}>Done</Button>
        <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={() => copyUrl(url)}>
          {#if copied}
            <Check class="size-4" />
            Copied
          {:else}
            <Copy class="size-4" />
            Copy URL
          {/if}
        </Button>
      </AlertDialog.Footer>
    {:else}
      {#if rotate.isError}
        <p class="text-sm text-destructive" role="alert">Couldn't regenerate the URL. Try again.</p>
      {/if}
      <AlertDialog.Footer>
        <AlertDialog.Cancel disabled={rotate.isPending}>Keep current URL</AlertDialog.Cancel>
        <AlertDialog.Action
          class={buttonVariants({ variant: "destructive" })}
          disabled={rotate.isPending}
          onclick={() => rotate.mutate(undefined)}
        >
          {#if rotate.isPending}
            <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
            Regenerating…
          {:else}
            Regenerate URL
          {/if}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    {/if}
  </AlertDialog.Content>
</AlertDialog.Root>
