<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FacehashAvatar from "./FacehashAvatar.svelte";

  const { Story } = defineMeta({
    title: "FacehashAvatar",
    component: FacehashAvatar,
    tags: ["autodocs"],
  });

  const svgUrl = (fill: string, label: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" fill="${fill}"/><text x="96" y="112" font-family="sans-serif" font-size="48" text-anchor="middle" fill="#fff">${label}</text></svg>`,
    )}`;

  const originalUrl = svgUrl("#6366f1", "orig");
  const variantSrcset = `${svgUrl("#0ea5e9", "48")} 48w, ${svgUrl("#a855f7", "96")} 96w`;
  const brokenUrl = "data:image/png;base64,AAAA";
  const brokenSrcset = `${brokenUrl} 48w`;
</script>

<Story name="Loading" asChild>
  <FacehashAvatar id="person-ada" name="Ada Lovelace" loading class="size-16" />
</Story>

<Story name="Empty" asChild>
  <FacehashAvatar id="person-ada" name="Ada Lovelace" class="size-16" />
</Story>

<Story name="Populated" asChild>
  <FacehashAvatar
    id="person-ada"
    name="Ada Lovelace"
    imageUrl={originalUrl}
    srcset={variantSrcset}
    sizes="64px"
    class="size-16"
  />
</Story>

<Story name="Missing variant" asChild>
  <FacehashAvatar
    id="person-grace"
    name="Grace Hopper"
    imageUrl={originalUrl}
    srcset={brokenSrcset}
    sizes="64px"
    class="size-16"
  />
</Story>

<Story name="Error" asChild>
  <FacehashAvatar
    id="person-alan"
    name="Alan Turing"
    imageUrl={brokenUrl}
    srcset={brokenSrcset}
    sizes="64px"
    class="size-16"
  />
</Story>
