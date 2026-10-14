<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { DM_MOVE_MESSAGES_MAX } from "@reintersect/zero/mutations";
  import { COMPOSER_SURFACE_CLASS } from "$lib/components/circleChat/composer/composerSurface";

  interface Props {
    count: number;
    capped: boolean;
    oncancel: () => void;
    onmove: () => void;
    class?: string;
  }

  const { count, capped, oncancel, onmove, class: className }: Props = $props();

  const hint = $derived(
    capped
      ? m.dm_extras_move_bar_limit({ max: DM_MOVE_MESSAGES_MAX })
      : m.dm_extras_move_bar_hint(),
  );

  const takeFocus = (node: HTMLElement) => node.focus({ preventScroll: true });
</script>

<section
  class={cn(
    "@container/move-bar px-2 pb-[max(0.75rem,var(--viewport-safe-bottom,0px))] pt-2 outline-none sm:px-4",
    className,
  )}
  aria-label={m.dm_extras_move_bar_label()}
  tabindex="-1"
  data-dm-move-bar=""
  {@attach takeFocus}
>
  <div
    class={cn(
      "flex min-h-[3.25rem] items-center gap-2 rounded-3xl border py-1.5 pl-2 pr-2 @[30rem]/move-bar:pl-4",
      COMPOSER_SURFACE_CLASS,
    )}
  >
    <p
      class="sr-only min-w-0 flex-1 text-pretty text-[13px] leading-5 text-muted-foreground @[30rem]/move-bar:not-sr-only"
      aria-live="polite"
    >
      {hint}
    </p>
    <Button
      variant="ghost"
      size="sm"
      class="h-9 shrink-0 rounded-full px-3.5 text-muted-foreground hover:text-foreground"
      onclick={oncancel}
    >
      {m.common_actions_cancel()}
    </Button>
    <Button size="sm" class="ml-auto h-9 shrink-0 rounded-full px-4 tabular-nums" onclick={onmove}>
      {m.dm_extras_move_bar_action({ count })}
    </Button>
  </div>
</section>
