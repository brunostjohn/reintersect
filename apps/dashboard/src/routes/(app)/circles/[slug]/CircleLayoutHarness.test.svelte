<script lang="ts">
  import ChatComposerProbe from "$lib/components/circleChat/shell/ChatComposerProbe.test.svelte";
  import Layout from "./+layout.svelte";

  interface Props {
    slug: string;
    composer: boolean;
  }

  const { slug, composer }: Props = $props();
</script>

<Layout data={{ slug }} params={{ slug }}>
  {#if composer}
    <ChatComposerProbe />
  {:else}
    <p data-testid="circle-page">{slug}</p>
  {/if}
</Layout>
