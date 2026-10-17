<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { ROW_FLASH_CLASS } from "./chatRowHighlight";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span aria-hidden="true" class={cn(ROW_FLASH_CLASS, className)} data-chat-row-flash=""></span>

<style>
  :global(:is([data-permalink-target], [data-navigation-target])) [data-chat-row-flash] {
    opacity: 1;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global([data-permalink-target]) [data-chat-row-flash] {
      animation: chat-row-flash 3500ms cubic-bezier(0.77, 0, 0.175, 1) 1500ms forwards;
    }

    :global([data-navigation-target]) [data-chat-row-flash] {
      animation: chat-row-pulse 2400ms ease-in-out forwards;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global([data-navigation-target]) [data-chat-row-flash] {
      animation: chat-row-settle 2400ms linear forwards;
    }
  }

  @keyframes chat-row-flash {
    to {
      opacity: 0;
    }
  }

  @keyframes chat-row-pulse {
    0% {
      opacity: 0;
    }

    18% {
      opacity: 1;
    }

    36% {
      opacity: 0.35;
    }

    54% {
      opacity: 1;
    }

    72% {
      opacity: 0.35;
    }

    86% {
      opacity: 0.7;
    }

    100% {
      opacity: 0;
    }
  }

  @keyframes chat-row-settle {
    0%,
    65% {
      opacity: 1;
    }

    100% {
      opacity: 0;
    }
  }
</style>
