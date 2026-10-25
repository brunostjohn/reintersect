<script lang="ts">
  import { BorderBeam } from "./index";

  interface Props {
    active?: boolean;
    strength?: number;
    onActivate?: () => void;
    onDeactivate?: () => void;
  }

  const { active = true, strength, onActivate, onDeactivate }: Props = $props();
</script>

<BorderBeam {active} {strength} {onActivate} {onDeactivate} class="beam-host">
  <div data-testid="beam-child">Content</div>
</BorderBeam>
