<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SubagentTabPlayground from "./SubagentTabPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Subagent tab",
    component: SubagentTabPlayground,
    parameters: {
      layout: "centered",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });
</script>

<Story name="Running and streaming" args={{ scenario: "running" }} />
<Story name="Completed" args={{ scenario: "completed" }} />
<Story name="With messages from the main agent" args={{ scenario: "messaged" }} />
<Story name="Failed" args={{ scenario: "failed" }} />
<Story name="Failed with a long error" args={{ scenario: "failedLong" }} />
<Story name="Stopped mid-step" args={{ scenario: "frozen" }} />
<Story name="Lost with the sandbox" args={{ scenario: "lost" }} />
<Story name="Missing" args={{ scenario: "missing" }} />
<Story name="Transcript loading" args={{ scenario: "loading" }} />
<Story name="Nothing recorded" args={{ scenario: "empty" }} />
<Story name="Long transcript" args={{ scenario: "long" }} />
<Story
  name="Phone"
  args={{ scenario: "running", phone: true }}
  globals={{ viewport: { value: "phone390", isRotated: false } }}
/>
