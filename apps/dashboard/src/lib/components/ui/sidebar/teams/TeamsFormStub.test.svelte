<script lang="ts">
  interface Props {
    external?: boolean;
    kindChoice?: boolean;
    hideCancel?: boolean;
    onCancel?: () => void;
  }

  const { external = false, kindChoice = false }: Props = $props();
</script>

<span
  data-testid="teamsFormStub"
  data-external={String(external)}
  data-kind-choice={String(kindChoice)}
></span>
