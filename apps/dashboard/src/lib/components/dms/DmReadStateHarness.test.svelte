<script lang="ts">
  import { useDmReadState } from "./dmReadState.svelte";

  interface Props {
    initialPartnerId: string;
  }

  const { initialPartnerId }: Props = $props();

  // svelte-ignore state_referenced_locally
  let partnerId = $state(initialPartnerId);

  const read = useDmReadState({
    partnerId: () => partnerId,
    rows: () => [],
    complete: () => true,
    permalinked: () => false,
  });

  export const markLatestRead = () => read.markLatestRead();
  export const setPartnerId = (nextPartnerId: string) => {
    partnerId = nextPartnerId;
  };
</script>
