<script lang="ts">
  import KeyRound from "@lucide/svelte/icons/key-round";
  import { m } from "@reintersect/copy/messages";
  import CopyValue from "./CopyValue.svelte";

  interface RevealedValue {
    readonly label: string;
    readonly value: string;
    readonly copyLabel: string;
    readonly secret: boolean;
  }

  interface Props {
    secrets: ReadonlyArray<RevealedValue>;
    note?: string;
  }

  const { secrets, note }: Props = $props();
</script>

<div class="space-y-4">
  {#each secrets as secret (secret.label)}
    <CopyValue
      label={secret.label}
      value={secret.value}
      copyLabel={secret.copyLabel}
      secret={secret.secret}
    />
  {/each}
  <p class="flex items-start gap-2 text-[13px] text-muted-foreground">
    <span class="flex h-[1lh] shrink-0 items-center">
      <KeyRound class="size-3.5" aria-hidden="true" />
    </span>
    <span>{note ?? m.apps_secret_shown_once()}</span>
  </p>
</div>
