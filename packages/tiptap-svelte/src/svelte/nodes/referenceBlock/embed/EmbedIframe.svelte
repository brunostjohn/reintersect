<script lang="ts">
  import type { IframeEmbedTarget } from "@reintersect/effect/schema/embeds";
  import type { Attachment } from "svelte/attachments";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { embedResizeHeight } from "./embedMessages";
  import { EMBED_IFRAME_ALLOW, embedIframeSandbox, isSocialEmbed } from "./frame";

  interface Props {
    target: IframeEmbedTarget;
    src: string;
    title: string;
    lazy?: boolean;
    class?: string;
    style?: string;
    onload?: () => void;
    onresize?: (height: number) => void;
  }

  const {
    target,
    src,
    title,
    lazy = false,
    class: className,
    style,
    onload,
    onresize,
  }: Props = $props();

  const listenForResize: Attachment<HTMLIFrameElement> = (frame) => {
    if (!(onresize && isSocialEmbed(target))) return;

    const report = onresize;
    const social = target;
    const onmessage = (event: MessageEvent) => {
      const height = embedResizeHeight({
        target: social,
        message: event,
        frameWindow: frame.contentWindow,
      });

      if (Option.isSome(height)) report(height.value);
    };

    window.addEventListener("message", onmessage);

    return () => window.removeEventListener("message", onmessage);
  };
</script>

<iframe
  {src}
  {title}
  {style}
  allow={EMBED_IFRAME_ALLOW}
  allowfullscreen
  referrerpolicy="strict-origin-when-cross-origin"
  sandbox={embedIframeSandbox(target)}
  loading={lazy ? "lazy" : "eager"}
  class={cn("block border-0", className)}
  style:color-scheme="normal"
  data-embed-iframe={target._tag}
  {onload}
  {@attach listenForResize}
></iframe>
