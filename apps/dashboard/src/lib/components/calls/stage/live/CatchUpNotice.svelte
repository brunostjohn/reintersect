<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { CallCatchUp, CallCatchUpLine } from "$lib/components/calls/types";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { cubicOut } from "svelte/easing";
  import { on } from "svelte/events";
  import { fade, fly } from "svelte/transition";
  import CatchUpBody from "./CatchUpBody.svelte";
  import { activityDone, CATCH_UP_IDLE, recordMove } from "./catchUpActivity";

  interface Props {
    catchUp: CallCatchUp;
    onDismiss: () => void;
    onOpen?: (line: CallCatchUpLine) => void;
  }

  const { catchUp, onDismiss, onOpen }: Props = $props();

  const ENTER_MS = 200;
  const LEAVE_MS = 150;
  const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

  let activity = $state.raw(CATCH_UP_IDLE);

  const reducedMotion = () => globalThis.matchMedia?.(REDUCED_MOTION).matches === true;

  const enter = (node: Element) =>
    reducedMotion()
      ? fade(node, { duration: LEAVE_MS })
      : fly(node, { y: -8, duration: ENTER_MS, easing: cubicOut });

  const leave = (node: Element) => fade(node, { duration: LEAVE_MS });

  const dismissible: Attachment<HTMLElement> = (node) => {
    const offs: (() => void)[] = [];
    const timer = setTimeout(() => {
      offs.push(
        on(window, "pointerdown", (event) => {
          if (event.target instanceof Node && node.contains(event.target)) return;

          onDismiss();
        }),
        on(window, "pointermove", (event) => {
          activity = recordMove(activity, event.timeStamp);
          if (activityDone(activity)) onDismiss();
        }),
      );
    });

    return () => {
      clearTimeout(timer);
      for (const off of offs) off();
    };
  };
</script>

<div
  class="w-[min(100%,26rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground/90 p-3 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
  role="status"
  aria-live="polite"
  in:enter
  out:leave
  {@attach dismissible}
>
  <CatchUpBody {catchUp} title={m.calls_catchup_title()} {onOpen}>
    {#snippet action()}
      <Button
        variant="ghost"
        size="icon"
        class="-my-1.5 -mr-1.5 size-7 shrink-0 rounded-md text-muted-foreground"
        aria-label={m.common_actions_dismiss()}
        onclick={onDismiss}
      >
        <X />
      </Button>
    {/snippet}
  </CatchUpBody>
</div>
