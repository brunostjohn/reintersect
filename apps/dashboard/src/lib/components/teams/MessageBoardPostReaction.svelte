<script lang="ts">
  import { type InferOutput } from "$lib/backendClient";
  import { useEmojiColour, type SessionStore } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    session: SessionStore;
    reaction: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number]["reactions"][number];
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reaction, session, onReact, onUnreact }: Props = $props();

  const isReacted = $derived(
    reaction.users?.some((user) => user.createdByMember.user.id === session.user?.id)
  );

  const handleClick = () => {
    if (isReacted) {
      onUnreact?.(reaction.emoji);
    } else {
      onReact?.(reaction.emoji);
    }
  };

  const colorLuminance = (hex: string, lum: number) => {
    hex = String(hex).replace(/[^0-9a-f]/gi, "");
    if (hex.length < 6) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    lum = lum || 0;

    let rgb = "#";
    let c: number;
    let i: number;
    for (i = 0; i < 3; i++) {
      c = parseInt(hex.substr(i * 2, 2), 16);
      c = Math.round(Math.min(Math.max(0, c + c * lum), 255)).toString(16);
      rgb += ("00" + c).substr(c.length);
    }

    return rgb;
  };

  const colourStore = useEmojiColour(() => ({ emoji: reaction.emoji }));

  const borderStyle = $derived(
    colourStore.colours
      ? [
          `background: linear-gradient(to left bottom, ${colourStore.colours
            .slice(0, 3)
            .map((c) => (isReacted ? colorLuminance(c, -0.2) : `${c}a0`))
            .join(", ")})`,
        ].join(";")
      : ""
  );

  const backgroundStyle = $derived(
    isReacted
      ? `background: linear-gradient(to right bottom, ${colourStore.colours
          ?.slice(0, 3)
          .map((c) => colorLuminance(c, -0.2))
          .sort()
          .join(", ")})`
      : ""
  );

  const textStyle = $derived(
    isReacted
      ? `color: ${colorLuminance(colourStore.colours?.toSorted()?.[Math.round((colourStore.colours.length / 4) * 3)] ?? "#000000", 0.9)}`
      : ""
  );
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...mergeProps(props, { onclick: createNonPropagatingHandler(handleClick) })}
        class:border-muted-foreground={(colourStore.colours?.length ?? 0) > 0}
        class:border-opacity-20={(colourStore.colours?.length ?? 0) === 0}
        style={borderStyle}
        class="relative flex items-center justify-center rounded-full p-0.5"
      >
        <div
          class="group relative flex h-full w-full items-center gap-2 rounded-full px-3 py-2 text-sm"
          style={backgroundStyle}
        >
          <div
            class={cn(
              "bg-background pointer-events-none absolute inset-0 rounded-full transition-all",
              isReacted
                ? "bg-opacity-60 group-hover:bg-opacity-50"
                : "bg-opacity-100 group-hover:bg-opacity-75"
            )}
            aria-hidden="true"
          ></div>
          <p class="relative leading-none">
            {reaction.emoji}
          </p>
          <p class="text-muted-foreground relative leading-none" style={textStyle}>
            {reaction._count.emoji}
          </p>
        </div>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content></Tooltip.Content>
</Tooltip.Root>
