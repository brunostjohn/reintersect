<script module lang="ts">
  import type { ReviewFile, ReviewPatch } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReviewFileHeader from "./ReviewFileHeader.svelte";
  import { parseReviewPatch, reviewFilesFromSummaries } from "./reviewFiles";
  import { REVIEW_STORY_PATCH, storyFileSummary, storyPatchSections } from "./reviewStoryFixtures";

  const [section = ""] = storyPatchSections(REVIEW_STORY_PATCH);
  const [file] = reviewFilesFromSummaries([storyFileSummary(section)], []);
  const diff = parseReviewPatch(section, "story:header");

  if (file === undefined || diff === undefined) throw new Error("story fixture did not parse");

  const STORY_FILE: ReviewFile = file;
  const READY: ReviewPatch = { kind: "ready", diff };
  const RENAMED: ReviewFile = {
    ...STORY_FILE,
    status: "renamed",
    previousPath: "apps/background-jobs/src/ai/compaction/summary.test.ts",
  };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Review file header",
    component: ReviewFileHeader,
    args: { file: STORY_FILE, patch: READY, collapsed: false, onToggle: () => undefined },
  });
</script>

<Story name="Shown" />
<Story name="Collapsed" args={{ collapsed: true }} />
<Story name="Renamed" args={{ file: RENAMED }} />
<Story name="Loading" args={{ patch: { kind: "loading" }, collapsed: true }} />
<Story name="Binary" args={{ patch: { kind: "binary" }, collapsed: true }} />
<Story name="No line changes" args={{ patch: { kind: "empty" }, collapsed: true }} />
<Story name="Too large" args={{ patch: { kind: "tooLarge" }, collapsed: true }} />
<Story name="Kept without its patch" args={{ patch: { kind: "notStored" }, collapsed: true }} />
<Story name="Failed" args={{ patch: { kind: "failed" }, collapsed: true }} />
