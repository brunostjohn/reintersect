<script lang="ts">
  import { Tooltip as TooltipPrimitive } from "bits-ui";
  import { MediaQuery } from "svelte/reactivity";

  const {
    disabled,
    ignoreNonKeyboardFocus = true,
    ...restProps
  }: TooltipPrimitive.ProviderProps = $props();

  // Touch input has no hover, so a tooltip can only appear via tap focus — a flash over
  // whatever the tap opened. Disable tooltips entirely on touch-only devices.
  const touchOnly = new MediaQuery("(hover: none) and (pointer: coarse)");
</script>

<TooltipPrimitive.Provider
  disabled={disabled ?? touchOnly.current}
  {ignoreNonKeyboardFocus}
  {...restProps}
/>
