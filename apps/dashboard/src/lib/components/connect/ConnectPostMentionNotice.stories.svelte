<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ConnectPostMentionNoticePlayground from "./ConnectPostMentionNoticePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Post mention notice",
    component: ConnectPostMentionNoticePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const NOTICE = m.connect_composer_post_mention_notice();

  const showsNotice = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(await within(canvasElement).findByText(NOTICE)).toBeVisible();
  };

  const hidesNotice = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(within(canvasElement).queryByText(NOTICE)).not.toBeInTheDocument();
  };
</script>

<Story name="Slack connection" args={{ state: "slack" }} play={showsNotice} />
<Story name="Reintersect connection" args={{ state: "reintersect" }} play={showsNotice} />
<Story
  name="Slack connection (phone)"
  args={{ state: "slack", width: "w-[343px]" }}
  globals={PHONE}
  play={showsNotice}
/>
<Story name="No mention hides the notice" args={{ mentioned: false }} play={hidesNotice} />
<Story name="Disconnected hides the notice" args={{ state: "disconnected" }} play={hidesNotice} />
<Story name="Loading hides the notice" args={{ state: "loading" }} play={hidesNotice} />
<Story name="Error hides the notice" args={{ state: "error" }} play={hidesNotice} />
<Story name="Not connected hides the notice" args={{ state: "empty" }} play={hidesNotice} />
