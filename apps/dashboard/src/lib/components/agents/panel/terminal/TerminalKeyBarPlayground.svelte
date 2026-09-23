<script lang="ts">
  import type { TerminalKeyTarget } from "./types.ts";
  import TerminalKeyBar from "./TerminalKeyBar.svelte";

  interface Props {
    stickyCtrl?: boolean;
    disabled?: boolean;
    phone?: boolean;
  }

  const { stickyCtrl = false, disabled = false, phone = false }: Props = $props();

  let sticky = $derived(stickyCtrl);
  let lastInput = $state("");

  const target: TerminalKeyTarget = {
    get stickyCtrl() {
      return sticky;
    },
    applicationCursorKeys: false,
    input: (sequence) => {
      lastInput = JSON.stringify(sequence);
    },
    toggleStickyCtrl: () => {
      sticky = !sticky;
    },
    paste: () => {
      lastInput = "paste";
    },
  };
</script>

<div class={phone ? "w-[390px]" : "w-full max-w-3xl"}>
  <div class="bg-background text-foreground border border-border/70">
    <div class="h-24 px-3 py-2 font-mono text-[13px] text-muted-foreground">
      {lastInput === "" ? "Press a key" : `Sent ${lastInput}`}
    </div>
    <TerminalKeyBar {disabled} terminal={target} />
  </div>
</div>
