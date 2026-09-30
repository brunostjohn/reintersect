<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentCallLinksPlayground from "./AgentCallLinksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Call links",
    component: AgentCallLinksPlayground,
    parameters: {
      docs: {
        description: {
          component:
            "Call links in an agent reply. A recap link in a sentence is a call chip that opens at its moment; on its own line it is a call block. A share link becomes the call it names once the host confirms the reader can open it, and stays a link otherwise.",
        },
      },
    },
  });

  const RECAP =
    "https://app.reintersect.com/circles/product/conversation/post_1/call/call_1/summary";

  const SHARE = "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

  const INLINE = `Northwind agreed to $18 a seat [in the pricing call](${RECAP}?segment=12), as long as the pilot starts in October.`;

  const BLOCK = `Here is the moment they agreed:\n\n[Pricing review](${RECAP}?segment=12)\n\nThe pilot starts in October.`;

  const SHARED = `The recap Grace shared covers it: [the recap](${SHARE}?segment=12).`;
</script>

<Story name="Recap link in a sentence" args={{ content: INLINE }} />

<Story name="Recap link on its own line" args={{ content: BLOCK }} />

<Story name="Share link the reader can open" args={{ content: SHARED }} />

<Story name="Share link the reader can't open" args={{ content: SHARED, shareOpens: false }} />

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ content: `${INLINE}\n\n${BLOCK}` }}
/>
