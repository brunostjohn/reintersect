<script lang="ts">
  import type { FeatureSelection } from "./feature-types";
  import ClosingInvitation from "./ClosingInvitation.svelte";
  import FeatureBento from "./FeatureBento.svelte";

  interface Props {
    onSelectFeature: (selection: FeatureSelection) => void;
    featuresSuspended: boolean;
  }

  const { onSelectFeature, featuresSuspended }: Props = $props();
</script>

<div class="homepage-supporting">
  <section class="homepage-practical" aria-labelledby="homepage-supporting-title">
    <div class="homepage-practical-intro">
      <h2 id="homepage-supporting-title">The rest of Reintersect.</h2>
      <p>A few more things that didn’t fit above.</p>
    </div>
    <FeatureBento section="supporting" suspended={featuresSuspended} onSelect={onSelectFeature} />
  </section>
</div>

<ClosingInvitation suspended={featuresSuspended} />
