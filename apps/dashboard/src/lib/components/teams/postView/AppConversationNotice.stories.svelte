<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppConversationNoticePlayground from "./AppConversationNoticePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/App conversation notice",
    component: AppConversationNoticePlayground,
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Unpromoted" />
<Story name="UnnamedStream" args={{ streamName: null }} />
<Story name="LongStreamName" args={{ streamName: "Production deploys and incident alerts" }} />
<Story name="Promoted" args={{ promotedAt: 1_758_700_000_000 }} />
<Story name="NotAnApp" args={{ appStreamId: null }} />
<Story name="Phone" globals={phoneViewport} />
