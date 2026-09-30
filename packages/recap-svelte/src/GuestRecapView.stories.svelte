<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GuestRecapPlayground from "./GuestRecapPlayground.svelte";

  const { Story } = defineMeta({
    title: "Recap/Guest recap",
    component: GuestRecapPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
      docs: {
        description: {
          component:
            "The public recap that shared.reintersect.com renders for invited guests and share links. Guests get the summary only, in a centred reading column with the wordmark lined up above it: no transcript, no chat and no time chips. The heading is the call's own title, and the meta line names only the workspace: a guest never sees the circle or the conversation. An untitled call reads as a call with the workspace.",
        },
      },
    },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const TABLET = { viewport: { value: "tablet", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

<Story name="Ready" />

<Story name="Light mode" parameters={LIGHT} />

<Story name="External call" args={{ fixture: "pitched" }} />

<Story name="Assessing a vendor" args={{ fixture: "assess" }} />

<Story name="Notes only" args={{ fixture: "notesOnly" }} />

<Story name="Untitled call" args={{ untitled: true }} />

<Story name="Filtered to next steps" args={{ view: "next-steps" }} />

<Story name="Long call" args={{ long: true }} />

<Story name="Tablet" globals={TABLET} />

<Story name="Phone 390" globals={PHONE_390} />

<Story name="Phone 390, untitled call" globals={PHONE_390} args={{ untitled: true }} />

<Story name="Phone" globals={PHONE} />

<Story name="Phone, light mode" globals={PHONE} parameters={LIGHT} />

<Story name="Phone, external call" globals={PHONE} args={{ fixture: "assess" }} />

<Story name="Phone, untitled call" globals={PHONE} args={{ untitled: true }} />
