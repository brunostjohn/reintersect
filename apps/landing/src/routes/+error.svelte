<script lang="ts">
  import { page } from "$app/state";
  import ErrorPage from "$lib/components/error/ErrorPage.svelte";
</script>

<ErrorPage status={page.status} href={page.url.href} />
