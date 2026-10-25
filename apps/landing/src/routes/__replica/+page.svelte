<script lang="ts">
  import CallGallery from "$lib/components/replica/gallery/CallGallery.svelte";
  import IntegrationMomentsGallery from "$lib/components/replica/gallery/IntegrationMomentsGallery.svelte";
  import RecordsGallery from "$lib/components/replica/gallery/RecordsGallery.svelte";
  import ShellGallery from "$lib/components/replica/gallery/ShellGallery.svelte";
</script>

<div class="replica-gallery-page">
  <ShellGallery />
  <RecordsGallery />
  <CallGallery />
  <IntegrationMomentsGallery />
</div>

<style>
  .replica-gallery-page {
    min-height: 100vh;
    background: #080809;
    color: #fafafa;
  }
</style>
