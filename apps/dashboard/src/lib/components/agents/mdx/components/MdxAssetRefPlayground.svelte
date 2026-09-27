<script lang="ts">
  import type { MessageAttachment } from "$lib/components/agents/model";
  import { untrack } from "svelte";
  import { setAttachmentContext } from "$lib/components/agents/mdx/attachmentContext";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import MdxAssetRef from "./MdxAssetRef.svelte";

  type StorySource = "attached" | "video" | "synced" | "loading" | "missing";

  interface Props {
    source: StorySource;
    attributes: Record<string, unknown>;
  }

  const { source, attributes }: Props = $props();

  const REPORT: MessageAttachment = {
    id: "attachment-story",
    position: 0,
    fileUpload: {
      id: "file-story",
      fileName: "Q3 board report.pdf",
      mimeType: "application/pdf",
      fileSize: 482_000,
      pageCount: 18,
    },
  };

  const DEMO: MessageAttachment = {
    id: "attachment-story-video",
    position: 1,
    fileUpload: {
      id: "file-story-video",
      fileName: "Onboarding walkthrough.mp4",
      mimeType: "video/mp4",
      fileSize: 48_200_000,
      pageCount: null,
    },
  };

  const SYNCED_FILE = {
    id: "file-story",
    fileName: "Pricing model.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    fileSize: 96_000,
    pageCount: null,
    agentConversationId: "conversation-story",
    agentConversationAttachment: undefined,
  };

  untrack(() => {
    setAttachmentContext(() => {
      if (source === "attached") return [REPORT];
      if (source === "video") return [DEMO];

      return [];
    });
    setStoryZero(() => {
      if (source === "synced") return { current: SYNCED_FILE, details: COMPLETE };
      if (source === "missing") return { current: undefined, details: COMPLETE };

      return { current: undefined, details: UNKNOWN };
    });
  });
</script>

<p class="text-foreground max-w-xl text-sm leading-6">
  <!-- i18n-ignore: story prose around the chip -->
  Churn fell to 3% in the third quarter, driven by the annual plan migration.
  <MdxAssetRef props={attributes} />
</p>
