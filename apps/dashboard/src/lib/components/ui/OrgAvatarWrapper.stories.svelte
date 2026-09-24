<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OrgAvatarWrapper from "./OrgAvatarWrapper.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/UI/Workspace avatar",
    component: OrgAvatarWrapper,
  });

  const svgUrl = (fill: string, label: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${fill}"/><text x="128" y="148" font-family="sans-serif" font-size="56" text-anchor="middle" fill="#fff">${label}</text></svg>`,
    )}`;

  const originalUrl = svgUrl("#6366f1", "orig");
  const variantSrcset = `${svgUrl("#0ea5e9", "64")} 64w, ${svgUrl("#a855f7", "128")} 128w, ${svgUrl("#16a34a", "256")} 256w`;
  const brokenUrl = "data:image/png;base64,AAAA";
  const brokenSrcset = `${brokenUrl} 64w`;
</script>

<Story name="Empty" asChild>
  <OrgAvatarWrapper name="Acme workspace" orgId="org-acme" class="size-16" />
</Story>

<Story name="Original only" asChild>
  <OrgAvatarWrapper src={originalUrl} name="Acme workspace" orgId="org-acme" class="size-16" />
</Story>

<Story name="Populated" asChild>
  <OrgAvatarWrapper
    src={originalUrl}
    srcset={variantSrcset}
    sizes="64px"
    name="Acme workspace"
    orgId="org-acme"
    class="size-16"
  />
</Story>

<Story name="Missing variant" asChild>
  <OrgAvatarWrapper
    src={originalUrl}
    srcset={brokenSrcset}
    sizes="64px"
    name="Globex"
    orgId="org-globex"
    class="size-16"
  />
</Story>

<Story name="Error" asChild>
  <OrgAvatarWrapper
    src={brokenUrl}
    srcset={brokenSrcset}
    sizes="64px"
    name="Initech"
    orgId="org-initech"
    class="size-16"
  />
</Story>
