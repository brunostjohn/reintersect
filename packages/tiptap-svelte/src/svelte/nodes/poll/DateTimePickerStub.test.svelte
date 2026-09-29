<script lang="ts">
  interface Props {
    id?: string;
    datePlaceholder: string;
  }

  const { id, datePlaceholder }: Props = $props();
</script>

<button {id} type="button" data-date-time-picker-stub>{datePlaceholder}</button>
