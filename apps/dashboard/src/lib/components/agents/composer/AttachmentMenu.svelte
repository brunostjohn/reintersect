<script lang="ts">
  import type { ComposerAttachments } from "./composerAttachments.svelte";
  import ImagePlusIcon from "@lucide/svelte/icons/image-plus";
  import MonitorUpIcon from "@lucide/svelte/icons/monitor-up";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, IsPhone, Popover, PromptInput } from "@reintersect/ui";
  import { tick } from "svelte";
  import { toast } from "svelte-sonner";
  import { screenshotFileName } from "./attachmentNames";

  const MENU_ITEM_CLASS =
    "hover:bg-muted/50 focus-visible:bg-muted/50 text-primary flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-base outline-none transition-colors md:min-h-0 md:px-2 md:py-1.5 md:text-xs [&_svg]:size-5 md:[&_svg]:size-3.5";
  const CAPTURE_CANCELLED_ERRORS = ["NotAllowedError", "AbortError"];
  const supportsScreenshot =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function";

  interface Props {
    attachments: ComposerAttachments;
  }

  const { attachments }: Props = $props();

  const isPhone = new IsPhone();

  let open = $state(false);
  let popoverContent = $state<HTMLElement | null>(null);
  // biome-ignore lint/suspicious/noUnassignedVariables: bind:this assigns this element reference
  let fileInput: HTMLInputElement | undefined;

  const addSelectedFiles = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const { files } = input;
    if (files) attachments.add([...files], "picker");
    input.value = "";
  };

  const chooseFiles = () => {
    open = false;
    fileInput?.click();
  };

  const waitForVideoData = (video: HTMLVideoElement) =>
    new Promise<void>((resolve) => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        resolve();
        return;
      }

      video.addEventListener("loadeddata", () => resolve(), { once: true });
    });

  const captureFrame = async (stream: MediaStream) => {
    const video = document.createElement("video");

    try {
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      await waitForVideoData(video);
      if (video.videoWidth === 0 || video.videoHeight === 0) return null;

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d")?.drawImage(video, 0, 0);

      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally {
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    }
  };

  const startCapture = () =>
    navigator.mediaDevices
      .getDisplayMedia({ video: true, audio: false })
      .catch((error: unknown) => {
        const cancelled =
          error instanceof DOMException && CAPTURE_CANCELLED_ERRORS.includes(error.name);
        if (!cancelled) toast.error(m.agents_attachment_menu_capture_start_failed());

        return undefined;
      });

  const takeScreenshot = async () => {
    open = false;

    const stream = await startCapture();
    if (stream === undefined) return;

    const blob = await captureFrame(stream).catch(() => null);
    if (blob === null) {
      toast.error(m.agents_attachment_menu_capture_failed());
      return;
    }

    attachments.add([new File([blob], screenshotFileName(), { type: "image/png" })], "screenshot");
  };
</script>

<input
  bind:this={fileInput}
  class="sr-only"
  type="file"
  multiple
  tabindex="-1"
  onchange={addSelectedFiles}
  aria-label={m.agents_attachment_menu_choose_files()}
>

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <Drawer.Title class="sr-only">{m.agents_attachment_menu_add_attachment()}</Drawer.Title>
      {@render menuItems()}
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      bind:ref={popoverContent}
      side="top"
      sideOffset={8}
      align="start"
      class="border-card-foreground/15 bg-primary-foreground text-primary w-max min-w-56 rounded-xl border p-1 shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        void tick().then(() => popoverContent?.querySelector("button")?.focus());
      }}
    >
      {@render menuItems()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <PromptInput.Button
    {...props}
    class="border-card-foreground/15 rounded-full border"
    aria-label={m.agents_attachment_menu_add_attachment()}
  >
    <PlusIcon class="size-4" />
  </PromptInput.Button>
{/snippet}

{#snippet menuItems()}
  <button type="button" class={MENU_ITEM_CLASS} onclick={chooseFiles}>
    <ImagePlusIcon class="text-muted-foreground" />
    {m.common_actions_add_photos_or_files()}
  </button>
  {#if supportsScreenshot}
    <button type="button" class={MENU_ITEM_CLASS} onclick={() => void takeScreenshot()}>
      <MonitorUpIcon class="text-muted-foreground" />
      {m.agents_attachment_menu_take_screenshot()}
    </button>
  {/if}
{/snippet}
