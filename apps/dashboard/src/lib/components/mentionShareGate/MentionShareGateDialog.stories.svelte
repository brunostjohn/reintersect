<script module lang="ts">
  import type { GatedConversation } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MentionShareGateDialog from "./MentionShareGateDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Mentions/Share gate",
    component: MentionShareGateDialog,
    parameters: { layout: "fullscreen" },
  });

  const noop = () => undefined;

  const shareable: ReadonlyArray<GatedConversation> = [
    {
      id: "c-1",
      title: "Pricing rethink",
      canShare: true,
      missingMemberIds: [],
      missingTeamIds: ["circle-1"],
    },
    {
      id: "c-2",
      title: "Churn review",
      canShare: true,
      missingMemberIds: [],
      missingTeamIds: ["circle-1"],
    },
  ];

  const borrowed: ReadonlyArray<GatedConversation> = [
    {
      id: "c-3",
      title: "Fabia’s hiring loop",
      canShare: false,
      missingMemberIds: [],
      missingTeamIds: ["circle-1"],
    },
  ];
</script>

<Story name="Populated">
  <MentionShareGateDialog
    open
    audienceName="Product"
    canShare
    conversations={shareable}
    failed={false}
    sharing={false}
    onCancel={noop}
    onShare={noop}
    onSkip={noop}
  />
</Story>

<Story name="Sharing">
  <MentionShareGateDialog
    open
    audienceName="Product"
    canShare
    conversations={shareable}
    failed={false}
    sharing
    onCancel={noop}
    onShare={noop}
    onSkip={noop}
  />
</Story>

<Story name="Share failed">
  <MentionShareGateDialog
    open
    audienceName="Product"
    canShare
    conversations={shareable}
    failed
    sharing={false}
    onCancel={noop}
    onShare={noop}
    onSkip={noop}
  />
</Story>

<Story name="Nothing you can share">
  <MentionShareGateDialog
    open
    audienceName="Growth"
    canShare={false}
    conversations={borrowed}
    failed={false}
    sharing={false}
    onCancel={noop}
    onShare={noop}
    onSkip={noop}
  />
</Story>

<Story name="Closed">
  <MentionShareGateDialog
    open={false}
    audienceName="Product"
    canShare
    conversations={[]}
    failed={false}
    sharing={false}
    onCancel={noop}
    onShare={noop}
    onSkip={noop}
  />
</Story>
