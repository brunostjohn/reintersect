<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ActivityTabPlayground from "./ActivityTabPlayground.svelte";
  import { STORY_TASK_IDS } from "./activityStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Activity tab",
    component: ActivityTabPlayground,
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

<Story name="Empty" args={{ scenario: "empty" }} />
<Story
  name="Claude Code with output open"
  args={{ scenario: "claudeCode", expandedTaskId: STORY_TASK_IDS.devServer }}
/>
<Story name="Reintersect session" args={{ scenario: "reintersect" }} />
<Story name="Twelve tasks" args={{ scenario: "many" }} />
<Story name="Monitors" args={{ scenario: "monitors" }} />
<Story
  name="Monitor with events open"
  args={{ scenario: "monitors", expandedTaskId: STORY_TASK_IDS.prChecks }}
/>
<Story
  name="Monitors on a phone"
  args={{ scenario: "monitors", phone: true }}
  globals={{ viewport: { value: "phone390", isRotated: false } }}
/>
<Story name="Failed to load" args={{ scenario: "failed" }} />
<Story name="Loading" args={{ scenario: "loading" }} />
<Story
  name="Phone"
  args={{ scenario: "claudeCode", expandedTaskId: STORY_TASK_IDS.devServer, phone: true }}
  globals={{ viewport: { value: "phone390", isRotated: false } }}
/>
