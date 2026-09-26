<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GithubJobSteps from "./GithubJobSteps.svelte";
  import { GITHUB_STORY_JOB } from "./GithubStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/GitHub/Job steps",
    component: GithubJobSteps,
  });

  const stepAt = (step: (typeof GITHUB_STORY_JOB.steps)[number]) => {
    if (step.number < 3) return step;

    return {
      ...step,
      status: step.number === 3 ? "in_progress" : "queued",
      conclusion: null,
      durationMs: null,
    };
  };

  const GITHUB_JOB_RUNNING = {
    ...GITHUB_STORY_JOB,
    status: "in_progress",
    conclusion: null,
    completedAt: null,
    durationMs: null,
    startedAt: new Date(Date.now() - 45_000).toISOString(),
    steps: GITHUB_STORY_JOB.steps.map(stepAt),
  };
</script>

<Story name="Failed stage" args={{ details: GITHUB_STORY_JOB }} />
<Story
  name="Successful stages"
  args={{ details: { ...GITHUB_STORY_JOB, steps: GITHUB_STORY_JOB.steps.map((step) => ({ ...step, conclusion: "success" })) } }}
/>
<Story
  name="Running stage"
  args={{ details: { ...GITHUB_STORY_JOB, steps: GITHUB_STORY_JOB.steps.map((step) => step.number === 3 ? { ...step, status: "in_progress", conclusion: null, durationMs: null } : step) } }}
/>
<Story
  name="Running stage with live time"
  args={{ now: Date.now(), details: GITHUB_JOB_RUNNING }}
/>
<Story name="No stages yet" args={{ details: { ...GITHUB_STORY_JOB, steps: [] } }} />
<Story name="Unavailable" args={{ details: { ...GITHUB_STORY_JOB, steps: null } }} />
