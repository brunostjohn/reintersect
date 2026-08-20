<script lang="ts" module>
  import type { Animate, BlobatarOptions } from "blobatar";
  import type { HTMLImgAttributes, SVGAttributes } from "svelte/elements";

  type ImageAttributes = Omit<HTMLImgAttributes, "src">;

  type SvgAttributes = Omit<SVGAttributes<SVGSVGElement>, "children" | "viewBox">;

  type StaticProps = { animate?: false } & ImageAttributes;

  type AnimatedProps = { animate: Animate } & SvgAttributes;

  export type BlobatarProps = { name: string } & BlobatarOptions & (StaticProps | AnimatedProps);
</script>

<script lang="ts">
  import { _parts } from "blobatar";
  import { blobatarUri } from "blobatar/uri";
  import "blobatar/motion.css";

  const {
    name,
    size,
    background,
    palette,
    hue,
    tone,
    normalize,
    contrast,
    title,
    animate,
    expression,
    traits,
    ...rest
  }: BlobatarProps = $props();

  const options = $derived({
    size,
    background,
    palette,
    hue,
    tone,
    normalize,
    contrast,
    title,
    expression,
    traits,
  });

  const parts = $derived(animate ? _parts(name, { ...options, animate }) : undefined);
  const source = $derived(animate ? undefined : blobatarUri(name, options));

  const svgAttributes = $derived(rest as SvgAttributes);
  const imageAttributes = $derived(rest as ImageAttributes);

  const motionStyle = $derived(
    Object.entries(parts?.vars ?? {})
      .map(([property, value]) => `${property}:${value}`)
      .join(";"),
  );
  const style = $derived([motionStyle, svgAttributes.style].filter(Boolean).join(";"));
  const alt = $derived(imageAttributes.alt ?? title ?? "");
</script>

{#if parts}
  <!-- biome-ignore lint/a11y/noSvgWithoutTitle: titled blobatars carry a <title> first child and role="img"; untitled ones are decorative and aria-hidden. -->
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 100 100"
    width={size}
    height={size}
    role={title ? "img" : undefined}
    aria-hidden={title ? undefined : true}
    {...svgAttributes}
    {style}
  >
    {#if title}
      <title>{title}</title>
    {/if}
    {#if parts.bg}
      <path d={parts.bg.d} fill={parts.bg.fill} />
    {/if}
    <g class={parts.cls}>{@html parts.inner}</g>
  </svg>
{:else}
  <img src={source} width={size} height={size} {...imageAttributes} {alt}>
{/if}
