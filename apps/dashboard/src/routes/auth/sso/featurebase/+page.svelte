<script lang="ts">
  import { onMount } from "svelte";
  import { API_URL } from "$lib/constants";

  onMount(() => {
    window.location.href = `${API_URL}/member/featurebase/sso${window.location.search}`;
  });
</script>
