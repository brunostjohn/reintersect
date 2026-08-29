<script lang="ts">
  import { BorderBeam } from "./index";

  interface Props {
    active?: boolean;
    onActivate?: () => void;
    onDeactivate?: () => void;
  }

  const { active = true, onActivate, onDeactivate }: Props = $props();
</script>

<BorderBeam {active} {onActivate} {onDeactivate} class="beam-host">
  <div data-testid="beam-child">Content</div>
</BorderBeam>
