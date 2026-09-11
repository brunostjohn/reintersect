<script lang="ts">
  import DitherField from "$lib/components/homepage/DitherField.svelte";
  import HeroPreview from "$lib/components/homepage/HeroPreview.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import "./og-card.css";
</script>

<section class="og-card">
  <div class="og-brand"><LogoWithText /></div>
  <div class="og-mockup">
    <DitherField preset="hero" class="og-light" avoid=".og-brand" />
    <div class="og-mockup-clip"><HeroPreview /></div>
  </div>
</section>
