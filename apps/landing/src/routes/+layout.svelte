<script lang="ts">
  import "$lib/fonts/geist.css";
  import "@reintersect/tailwind-config/styles.css";
  import type { LayoutProps } from "./$types";
  import { page } from "$app/state";
  import SiteHead from "$lib/components/SiteHead.svelte";

  const { children }: LayoutProps = $props();
</script>

<SiteHead pathname={page.url.pathname} status={page.status} />

{@render children()}
