<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ShareLinkDialog from "$lib/components/publicLinks/ShareLinkDialog.svelte";
  import { RECAP_SHARE_COPY } from "./RecapShare.svelte";
  import RecapSharePlayground from "./RecapSharePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap share",
    component: ShareLinkDialog,
    parameters: { layout: "fullscreen" },
    args: { copy: RECAP_SHARE_COPY },
  });

  const LINK = "https://shared.reintersect.com/call/q3Vd8mP0bXz7Lk2Nw9TfYc4Rj6Hs1Ga5Ue0Oi8Ky2Ep";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => undefined;

  const HANDLERS = { onCreate: noop, onStop: noop, onCopy: noop };
</script>

<Story name="Not shared" args={{ open: true, link: null, pending: null, ...HANDLERS }} />

<Story name="Creating the link" args={{ open: true, link: null, pending: "create", ...HANDLERS }} />

<Story name="Shared" args={{ open: true, link: LINK, pending: null, ...HANDLERS }} />

<Story name="Stopping" args={{ open: true, link: LINK, pending: "stop", ...HANDLERS }} />

<Story asChild name="Click through">
  <RecapSharePlayground link={LINK} />
</Story>

<Story
  name="Phone not shared"
  globals={PHONE}
  args={{ open: true, link: null, pending: null, ...HANDLERS }}
/>

<Story
  name="Phone creating the link"
  globals={PHONE}
  args={{ open: true, link: null, pending: "create", ...HANDLERS }}
/>

<Story
  name="Phone shared"
  globals={PHONE}
  args={{ open: true, link: LINK, pending: null, ...HANDLERS }}
/>

<Story
  name="Phone stopping"
  globals={PHONE}
  args={{ open: true, link: LINK, pending: "stop", ...HANDLERS }}
/>

<Story asChild name="Phone click through" globals={PHONE}>
  <RecapSharePlayground link={LINK} />
</Story>
