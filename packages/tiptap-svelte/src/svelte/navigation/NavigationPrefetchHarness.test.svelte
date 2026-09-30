<script lang="ts">
  import type { NavigationTarget } from "./types";
  import { useNavigationPrefetch } from "./useNavigationPrefetch.svelte";

  let target = $state<NavigationTarget>();
  export const setTarget = (value: NavigationTarget | undefined) => {
    target = value;
  };

  useNavigationPrefetch(() => target);
</script>
