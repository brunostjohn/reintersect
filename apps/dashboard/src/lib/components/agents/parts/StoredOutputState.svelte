<script lang="ts">
  import type { MouseEventHandler } from "svelte/elements";
  import type { StoredOutputStatus } from "./itemDetail";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { useIdleArmed } from "$lib/hooks";

  const ANNOUNCE_AFTER_MS = 100;

  interface Props {
    status: StoredOutputStatus;
    onRetry: () => void;
    class?: string;
  }

  const { status, onRetry, class: className }: Props = $props();

  const announced = useIdleArmed(ANNOUNCE_AFTER_MS);

  const rowTriggerOf = (element: HTMLElement) =>
    Option.flatMap(Option.fromNullable(element.closest("[data-state][id]")), ({ id }) =>
      Array.findFirst(
        document.querySelectorAll<HTMLElement>("[aria-controls]"),
        (trigger) => trigger.getAttribute("aria-controls") === id,
      ),
    );

  const retry: MouseEventHandler<HTMLButtonElement> = ({ currentTarget: button }) => {
    if (document.activeElement === button) {
      Option.getOrElse(rowTriggerOf(button), () =>
        button.closest<HTMLElement>("[data-stored-output-state]"),
      )?.focus();
    }

    onRetry();
  };
</script>

<div role="status" tabindex="-1" data-stored-output-state={status}>
  {#if announced.current && status === "error"}
    <p
      class={cn(
        "text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs leading-5",
        className,
      )}
    >
      <TriangleAlertIcon class="text-destructive size-3.5 shrink-0" aria-hidden="true" />
      <span>{m.agents_activity_stored_output_failed()}</span>
      <button
        type="button"
        class="text-foreground hover:text-foreground/80 underline underline-offset-2"
        onclick={retry}
      >
        {m.common_actions_try_again()}
      </button>
    </p>
  {:else if announced.current}
    <span class="sr-only">{m.agents_activity_stored_output_loading()}</span>
  {/if}
</div>
