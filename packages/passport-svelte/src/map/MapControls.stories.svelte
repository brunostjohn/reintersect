<script module lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MapControls from "./MapControls.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Map controls",
    component: MapControls,
    parameters: { layout: "fullscreen" },
  });

  interface ControlsOptions {
    canZoomIn?: boolean;
    canZoomOut?: boolean;
    canFit?: boolean;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const INK = "#e0603a";
  const noop = () => undefined;
</script>

{#snippet controls(options: ControlsOptions)}
  <Tooltip.Provider>
    <div class="relative h-56 w-full" style:background-color={INK}>
      <MapControls
        canZoomIn={options.canZoomIn ?? true}
        canZoomOut={options.canZoomOut ?? true}
        canFit={options.canFit ?? true}
        onZoomIn={noop}
        onZoomOut={noop}
        onFit={noop}
      />
    </div>
  </Tooltip.Provider>
{/snippet}

<Story asChild name="Default">{@render controls({})}</Story>

<Story asChild name="Showing everything">{@render controls({ canFit: false })}</Story>

<Story asChild name="At minimum zoom">{@render controls({ canZoomOut: false })}</Story>

<Story asChild name="At maximum zoom">{@render controls({ canZoomIn: false })}</Story>

<Story asChild name="Phone" globals={PHONE}>{@render controls({})}</Story>

<Story asChild name="Phone at maximum zoom" globals={PHONE}>
  {@render controls({ canZoomIn: false })}
</Story>
