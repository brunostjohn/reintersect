<script lang="ts">
  import type { FeatureId } from "./feature-types";
  import { ILLUSTRATIONS } from "$lib/components/homepage/features/index";
  import { shimmerPacing } from "./feature-replay";
  import { FEATURES } from "./features";
  import "./feature-illustration.css";

  interface Props {
    featureId: FeatureId;
    expanded?: boolean;
  }

  const { featureId, expanded = false }: Props = $props();

  const Art = $derived(ILLUSTRATIONS[featureId]);
  const detailed = $derived(
    FEATURES.find((feature) => feature.id === featureId)?.section === "supporting" ||
      featureId === "alternatives" ||
      featureId === "action-owners" ||
      featureId === "connected-tools",
  );
</script>

<div
  class="feature-art"
  class:feature-art-expanded={expanded}
  class:feature-art-detailed={expanded && detailed}
  data-feature-illustration={featureId}
  data-nosnippet
  aria-hidden="true"
  inert
  {@attach shimmerPacing}
>
  <Art {expanded} />
</div>
