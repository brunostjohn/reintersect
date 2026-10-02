<script lang="ts">
  import { useDisclosure } from "./disclosureStore.svelte";

  interface Props {
    disclosureKey?: string;
    defaultOpen?: boolean;
    active?: boolean;
  }

  const { disclosureKey, defaultOpen = false, active }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey, { active: () => active ?? false });

  const open = $derived(disclosure.intent ?? active ?? defaultOpen);
</script>

<button
  type="button"
  data-testid="disclosure-toggle"
  aria-label="Toggle disclosure"
  aria-expanded={open}
  onclick={() => disclosure.set(!open)}
></button>
