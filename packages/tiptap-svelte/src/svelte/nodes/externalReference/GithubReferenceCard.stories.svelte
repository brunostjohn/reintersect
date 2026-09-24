<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GithubCardStoryHarness from "./GithubCardStoryHarness.svelte";
  import {
    GITHUB_STORY_FILE,
    GITHUB_STORY_ISSUE,
    GITHUB_STORY_JOB,
    GITHUB_STORY_PR,
    GITHUB_STORY_REPOSITORY,
    GITHUB_STORY_RUN,
    GITHUB_STORY_WORKFLOW,
  } from "./GithubStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/GitHub/Reference Card",
    component: GithubCardStoryHarness,
  });
</script>

<Story name="Pull request" args={{ details: GITHUB_STORY_PR }} />
<Story name="Merged pull request" args={{ details: { ...GITHUB_STORY_PR, state: "merged" } }} />
<Story
  name="Approved pull request"
  args={{ details: { ...GITHUB_STORY_PR, reviewDecision: "approved" } }}
/>
<Story
  name="Pull request without labels or avatar"
  args={{ details: { ...GITHUB_STORY_PR, labels: [], reviewDecision: null, authorAvatarUrl: null } }}
/>
<Story name="Issue" args={{ details: GITHUB_STORY_ISSUE }} />
<Story
  name="Closed issue"
  args={{ details: { ...GITHUB_STORY_ISSUE, state: "closed", stateReason: "completed", closedAt: "2026-09-22T08:10:00Z" } }}
/>
<Story
  name="Issue closed as not planned"
  args={{ details: { ...GITHUB_STORY_ISSUE, state: "closed", stateReason: "not_planned", closedAt: "2026-09-22T08:10:00Z" } }}
/>
<Story
  name="Issue without optional metadata"
  args={{ details: { ...GITHUB_STORY_ISSUE, description: null, author: null, authorAvatarUrl: null, labels: [], assignees: [], milestone: null, commentCount: 0 } }}
/>
<Story name="File" args={{ details: GITHUB_STORY_FILE }} />
<Story
  name="File without optional metadata"
  args={{ details: { ...GITHUB_STORY_FILE, language: null, size: null, lastCommitAt: null } }}
/>
<Story name="Repository" args={{ details: GITHUB_STORY_REPOSITORY }} />
<Story
  name="Repository without optional metadata"
  args={{ details: { ...GITHUB_STORY_REPOSITORY, description: null, readmeExcerpt: null, language: null, defaultBranch: null, openPrCount: null, pushedAt: null } }}
/>
<Story name="Workflow" args={{ details: GITHUB_STORY_WORKFLOW }} />
<Story name="Failed run" args={{ details: GITHUB_STORY_RUN }} />
<Story
  name="Successful run"
  args={{ details: { ...GITHUB_STORY_RUN, conclusion: "success", jobs: GITHUB_STORY_RUN.jobs.map((job) => ({ ...job, conclusion: "success", failedStep: null })) } }}
/>
<Story
  name="Running"
  args={{ details: { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null, startedAt: new Date(Date.now() - 65_000).toISOString(), completedAt: null, durationMs: null, jobs: GITHUB_STORY_RUN.jobs.map((job) => ({ ...job, status: "in_progress", conclusion: null, startedAt: new Date(Date.now() - 12_000).toISOString(), durationMs: null, failedStep: null })) } }}
/>
<Story
  name="No jobs yet"
  args={{ details: { ...GITHUB_STORY_RUN, status: "queued", conclusion: null, jobs: [], totalJobs: 0, durationMs: null } }}
/>
<Story
  name="Jobs unavailable"
  args={{ details: { ...GITHUB_STORY_RUN, jobs: [], jobsUnavailable: true } }}
/>
<Story name="More jobs" args={{ details: { ...GITHUB_STORY_RUN, totalJobs: 120 } }} />
<Story
  name="Long execution labels"
  args={{ details: { ...GITHUB_STORY_RUN, workflowName: "Build and validate every production application", runNumber: 123_456, jobs: GITHUB_STORY_RUN.jobs.map((job) => ({ ...job, name: `${job.name} across all supported environments and deployment targets`, failedStep: job.failedStep ? "packages/dashboard/src/components/navigation/validateProductionCompatibilityAcrossSupportedBrowsers.ts" : null })) } }}
/>
<Story
  name="Mixed job progress"
  args={{ details: { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null, totalJobs: GITHUB_STORY_RUN.jobs.length + 2, jobs: [...GITHUB_STORY_RUN.jobs, ...GITHUB_STORY_RUN.jobs.slice(0, 2).map((job) => ({ ...job, jobId: job.jobId + 100, status: job.jobId === 1 ? "in_progress" : "queued", conclusion: null, durationMs: null, failedStep: null }))] } }}
/>
<Story name="Job" args={{ details: GITHUB_STORY_JOB }} />

<Story
  name="Job without parent metadata"
  args={{ details: { ...GITHUB_STORY_JOB, workflowName: null, runNumber: null } }}
/>
<Story
  name="Pull request without CI run"
  args={{ details: { ...GITHUB_STORY_PR, checks: { total: 4, failing: 0, running: 0, runUrl: null } } }}
/>
<Story
  name="Pull request with pending external check"
  args={{ details: { ...GITHUB_STORY_PR, checks: { ...GITHUB_STORY_PR.checks, running: 1 } } }}
/>
<Story
  name="Pull request with failed check"
  args={{ details: { ...GITHUB_STORY_PR, checks: { ...GITHUB_STORY_PR.checks, failing: 1 } } }}
/>
<Story
  name="Repository with matching README title"
  args={{ details: { ...GITHUB_STORY_REPOSITORY, readmeExcerpt: "# Reintersect\n\n## What is this?\n\nThis is the company monorepo." } }}
/>

<Story
  name="Running job"
  args={{ details: { ...GITHUB_STORY_JOB, status: "in_progress", conclusion: null, startedAt: new Date(Date.now() - 65_000).toISOString(), completedAt: null, durationMs: null } }}
/>
<Story
  name="Job without timestamps"
  args={{ details: { ...GITHUB_STORY_JOB, startedAt: null, completedAt: null, durationMs: null } }}
/>

<Story
  name="Job with long parent workflow"
  args={{ details: { ...GITHUB_STORY_JOB, workflowName: "Deploy production services and run all integration suites", runNumber: 123_456 } }}
/>

<Story
  name="Completed run without jobs"
  args={{ details: { ...GITHUB_STORY_RUN, jobs: [], totalJobs: 0 } }}
/>
<Story
  name="Skipped job without steps"
  args={{ details: { ...GITHUB_STORY_JOB, conclusion: "skipped", steps: [] } }}
/>
