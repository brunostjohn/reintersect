<script module lang="ts">
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import PostResourcesPlayground from "./PostResourcesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Resources",
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          touch: { name: "Touch 390", type: "mobile", styles: { width: "390px", height: "844px" } },
        },
      },
    },
  });

  const touchViewport = { viewport: { value: "touch", isRotated: false } };

  const LINKED_PULL_REQUEST = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1612",
    url: "https://github.com/reintersect/dashboard/pull/1612",
    title: "Keep the replica lag alarm under two minutes",
    state: "open",
  };

  const LINKED_ISSUE = {
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-418",
    url: "https://linear.app/reintersect/issue/PLT-418",
    title: "Write the manual replica reset runbook",
    state: "In Progress",
    stateType: "started",
    stateColor: "#f2c94c",
  };

  const LINKED_PROJECT = {
    provider: "Linear" as const,
    externalRef: "linear:project:d7a104593844",
    url: "https://linear.app/reintersect/project/agents-d7a104593844",
    title: "Agents",
    state: "In Progress",
  };

  const LINKED_CYCLE = {
    provider: "Linear" as const,
    externalRef: "linear:cycle:ENG-12",
    url: "https://linear.app/reintersect/team/ENG/cycle/12",
    title: "ENG cycle 12",
  };

  const LINKED_PROJECT_UNSYNCHRONIZED = {
    provider: "Linear" as const,
    externalRef: "linear:project:b41f0c9e7731",
    url: "https://linear.app/reintersect/project/search-b41f0c9e7731",
    title: "Linear project b41f0c9e7731",
    synced: false,
  };

  const LINKED_MERGED = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1544",
    url: "https://github.com/reintersect/dashboard/pull/1544",
    title: "Move connector extraction onto the cheap model",
    state: "merged",
  };

  const LINKED_CLOSED = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1501",
    url: "https://github.com/reintersect/dashboard/pull/1501",
    title: "Retire the old sync health check",
    state: "closed",
  };

  const RELATED_MERGED = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1488",
    url: "https://github.com/reintersect/dashboard/pull/1488",
    title: "Split the replica reader off the primary pool",
    state: "merged",
  };

  const RELATED_CLOSED = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1433",
    url: "https://github.com/reintersect/dashboard/pull/1433",
    title: "Retire the nightly replica rebuild",
    state: "closed",
  };

  const RELATED_ISSUE = {
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-455",
    url: "https://linear.app/reintersect/issue/PLT-455",
    title: "Page the on-call engineer when the replica drifts",
    state: "In Progress",
    stateType: "started",
    stateColor: "#f2c94c",
  };

  const RELATED_BACKLOG = {
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-410",
    url: "https://linear.app/reintersect/issue/PLT-410",
    title: "Collect the sync incident notes in one place",
  };

  const RELATED_DONE = {
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-389",
    url: "https://linear.app/reintersect/issue/PLT-389",
    title: "Measure how long a replica rebuild actually takes",
    state: "Done",
    stateType: "completed",
    stateColor: "#5e6ad2",
  };

  const LINKED_MEETING = {
    provider: "Granola" as const,
    externalRef: "granola:meeting:not_789rW52nBkwW6k:2026-09-10",
    url: "https://notes.granola.ai/d/76a445dd-02aa-4c11-8b6c-f329655ef0a8",
    title: "Michael Lopp and Fabia on hiring the first staff engineer",
  };

  const LINKED_RENAMED = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1673",
    url: "https://github.com/reintersect/dashboard/pull/1673",
    title: "Hold the replica alarm at ninety seconds",
    savedTitle: "Keep the replica lag alarm under two minutes",
    state: "open",
  };

  const LINKED_UNSYNCHRONIZED = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1699",
    url: "https://github.com/reintersect/dashboard/pull/1699",
    title: "Waiting on the provider",
    synced: false,
  };

  const BOUND_BY_TOOL = {
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-502",
    url: "https://linear.app/reintersect/issue/PLT-502",
    title: "Replica drift runbook needs an owner",
    state: "In Progress",
    stateType: "started",
    stateColor: "#f2c94c",
    boundBy: "tool" as const,
  };

  const BOUND_BY_WRITE_BACK = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1655",
    url: "https://github.com/reintersect/dashboard/pull/1655",
    title: "Send the replica alarm through the pager",
    state: "open",
    boundBy: "write_back" as const,
  };

  const LINKED_WEB_PAGE = {
    provider: "Web" as const,
    externalRef: "web:https://vercel.com/blog/ai-sdk-6",
    url: "https://vercel.com/blog/ai-sdk-6",
    title: "AI SDK 6",
  };

  const LINKED_WEB_FAILED = {
    provider: "Web" as const,
    externalRef: "web:https://unreachable.example.org/launch",
    url: "https://unreachable.example.org/launch",
    title: "unreachable.example.org",
  };

  const LINKED_REINTERSECT_CONVERSATION = {
    provider: "Reintersect" as const,
    externalRef: "reintersect:post:post_runbook",
    url: "https://app.reintersect.com/circles/platform/conversation/post_runbook",
    title: "Replica reset runbook review",
  };

  const LINKED_REINTERSECT_DECISION = {
    provider: "Reintersect" as const,
    externalRef: "reintersect:decision:decision_alarm",
    url: "https://app.reintersect.com/circles/platform/conversation/post_runbook#decision-decision_alarm",
    title: "Hold the replica alarm at ninety seconds",
  };

  const LINKED_REINTERSECT_AGENT_CHAT = {
    provider: "Reintersect" as const,
    externalRef: "reintersect:agent:conversation_replica",
    url: "https://app.reintersect.com/agents/conversation_replica",
    title: "Plan the replica drift alerts",
  };

  const EVERY_PROVIDER = [
    LINKED_PULL_REQUEST,
    LINKED_ISSUE,
    LINKED_MEETING,
    LINKED_WEB_PAGE,
    LINKED_REINTERSECT_CONVERSATION,
  ];

  const MENTIONS_CONVERSATION: PostLinkRowData = {
    circleEmoji: "🛠️",
    circleName: "Platform",
    direction: "mentions",
    fromPostId: "post-source",
    href: "/circles/platform/conversation/post-runbook",
    id: "link-mentions",
    kind: "mention",
    postId: "post-runbook",
    reason: null,
    score: 0,
    teamId: "team-platform",
    title: "Write the manual replica reset runbook",
    toPostId: "post-runbook",
  };

  const MENTIONED_IN_CONVERSATION: PostLinkRowData = {
    circleEmoji: "👩‍💻",
    circleName: "All Hands",
    direction: "mentionedIn",
    fromPostId: "post-planning",
    href: "/circles/all-hands/conversation/post-planning",
    id: "link-mentioned-in",
    kind: "mention",
    postId: "post-planning",
    reason: null,
    score: 0,
    teamId: "team-all-hands",
    title: "Summer planning: sequencing search, mentions, and notifications",
    toPostId: "post-source",
  };

  const RELATED_CONVERSATION: PostLinkRowData = {
    circleEmoji: "💸",
    circleName: "Billing",
    direction: "related",
    fromPostId: "post-source",
    href: "/circles/billing/conversation/post-dunning",
    id: "link-related",
    kind: "similar",
    postId: "post-dunning",
    reason: "Invoice dunning after the Klipy migration",
    score: 0.4,
    teamId: "team-billing",
    title: "Duplicate invoices after the Klipy migration",
    toPostId: "post-dunning",
  };

  const EVERY_LINEAR_STATE = [
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-610",
      url: "https://linear.app/reintersect/issue/PLT-610",
      title: "Time stamp for search results",
      state: "Triage",
      stateType: "triage",
      stateColor: "#fc7840",
    },
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-611",
      url: "https://linear.app/reintersect/issue/PLT-611",
      title: "Collect the sync incident notes in one place",
      state: "Backlog",
      stateType: "backlog",
      stateColor: "#bec2c8",
    },
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-612",
      url: "https://linear.app/reintersect/issue/PLT-612",
      title: "Write the manual replica reset runbook",
      state: "Todo",
      stateType: "unstarted",
      stateColor: "#e2e2e2",
    },
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-613",
      url: "https://linear.app/reintersect/issue/PLT-613",
      title: "Page the on-call engineer when the replica drifts",
      state: "In Progress",
      stateType: "started",
      stateColor: "#f2c94c",
    },
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-614",
      url: "https://linear.app/reintersect/issue/PLT-614",
      title: "Measure how long a replica rebuild actually takes",
      state: "Done",
      stateType: "completed",
      stateColor: "#5e6ad2",
    },
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-615",
      url: "https://linear.app/reintersect/issue/PLT-615",
      title: "Rebuild the replica from the nightly snapshot",
      state: "Canceled",
      stateType: "canceled",
      stateColor: "#95a2b3",
    },
    {
      provider: "Linear" as const,
      externalRef: "linear:issue:PLT-616",
      url: "https://linear.app/reintersect/issue/PLT-616",
      title: "Replica lag alarm fires twice for one incident",
      state: "Duplicate",
      stateType: "duplicate",
      stateColor: "#95a2b3",
    },
  ];

  const TWO_LINKED = [LINKED_PULL_REQUEST, LINKED_ISSUE];
  const TWO_RELATED = [RELATED_MERGED, RELATED_CLOSED];
  const FOUR_LINKED = [LINKED_PULL_REQUEST, LINKED_ISSUE, LINKED_MERGED, LINKED_CLOSED];
  const FIVE_RELATED = [
    RELATED_MERGED,
    RELATED_ISSUE,
    RELATED_CLOSED,
    RELATED_BACKLOG,
    RELATED_DONE,
  ];
</script>

<Story name="Nothing shown yet">
  <PostResourcesPlayground postId="post-resources-empty" />
</Story>

<Story name="One linked row">
  <PostResourcesPlayground postId="post-resources-single" linked={[LINKED_PULL_REQUEST]} />
</Story>

<Story name="Granola meeting">
  <PostResourcesPlayground
    postId="post-resources-meeting"
    linked={[LINKED_MEETING, LINKED_PULL_REQUEST]}
    canManage
  />
</Story>

<Story name="Web and Reintersect">
  <PostResourcesPlayground
    postId="post-resources-web-reintersect"
    linked={[
      LINKED_WEB_PAGE,
      LINKED_WEB_FAILED,
      LINKED_REINTERSECT_CONVERSATION,
      LINKED_REINTERSECT_DECISION,
      LINKED_REINTERSECT_AGENT_CHAT,
    ]}
    canManage
    open
  />
</Story>

<Story name="Every provider">
  <PostResourcesPlayground postId="post-resources-every-provider" linked={EVERY_PROVIDER} open />
</Story>

<Story name="Every provider (touch)" globals={touchViewport}>
  <PostResourcesPlayground
    postId="post-resources-every-provider-touch"
    linked={EVERY_PROVIDER}
    canManage
    open
  />
</Story>

<Story name="Saved under another name">
  <PostResourcesPlayground
    postId="post-resources-saved-title"
    linked={[LINKED_RENAMED, LINKED_PULL_REQUEST]}
    canManage
    open
  />
</Story>

<Story name="Record not read yet">
  <PostResourcesPlayground
    postId="post-resources-unsynchronized"
    linked={[LINKED_UNSYNCHRONIZED, LINKED_PULL_REQUEST]}
    canManage
  />
</Story>

<Story name="Linear project and cycle">
  <PostResourcesPlayground
    postId="post-resources-linear-addressed"
    linked={[LINKED_PROJECT, LINKED_CYCLE, LINKED_PROJECT_UNSYNCHRONIZED, LINKED_ISSUE]}
    canManage
    open
  />
</Story>

<Story name="Every state">
  <PostResourcesPlayground
    postId="post-resources-every-state"
    linked={[LINKED_PULL_REQUEST, BOUND_BY_TOOL, BOUND_BY_WRITE_BACK]}
    related={[RELATED_MERGED]}
    mentions={[MENTIONS_CONVERSATION, MENTIONED_IN_CONVERSATION]}
    relatedPosts={[RELATED_CONVERSATION]}
    canManage
  />
</Story>

<Story name="Every Linear state">
  <PostResourcesPlayground postId="post-resources-linear-states" linked={EVERY_LINEAR_STATE} open />
</Story>

<Story name="Every Linear state (dark)">
  <div class="dark">
    <PostResourcesPlayground
      postId="post-resources-linear-states-dark"
      linked={EVERY_LINEAR_STATE}
      open
    />
  </div>
</Story>

<Story name="Linked and related">
  <PostResourcesPlayground
    postId="post-resources-mixed"
    linked={TWO_LINKED}
    related={TWO_RELATED}
  />
</Story>

<Story name="Nine rows">
  <PostResourcesPlayground
    postId="post-resources-nine"
    linked={FOUR_LINKED}
    related={FIVE_RELATED}
  />
</Story>

<Story name="Viewer can unlink">
  <PostResourcesPlayground
    postId="post-resources-manage"
    linked={TWO_LINKED}
    related={TWO_RELATED}
    canManage
  />
</Story>

<Story name="Viewer cannot unlink">
  <PostResourcesPlayground
    postId="post-resources-read-only"
    linked={TWO_LINKED}
    related={TWO_RELATED}
  />
</Story>

<Story name="Touch" globals={touchViewport}>
  <PostResourcesPlayground
    postId="post-resources-touch"
    linked={TWO_LINKED}
    related={TWO_RELATED}
    canManage
  />
</Story>

<Story
  name="Right-click menu"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surface = within(canvasElement.ownerDocument.body);

    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByRole("link", { name: /Keep the replica lag alarm/ }),
    });
    await expect(await surface.findByRole("menuitem", { name: "Copy link" })).toBeVisible();
  }}
>
  <PostResourcesPlayground
    postId="post-resources-context"
    open
    linked={TWO_LINKED}
    related={TWO_RELATED}
    canManage
  />
</Story>

<Story
  name="Insert into reply"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surface = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      canvas.getByRole("button", { name: /Write the manual replica reset runbook actions/ }),
    );
    await userEvent.click(await surface.findByRole("menuitem", { name: "Insert into reply" }));
    await expect(await canvas.findByRole("button", { name: /Linear issue: PLT-418/ })).toBeVisible();
    await expect(canvasElement.querySelector(".tiptap[contenteditable]")).toHaveFocus();
  }}
>
  <PostResourcesPlayground
    postId="post-resources-insert-into-reply"
    open
    linked={TWO_LINKED}
    related={TWO_RELATED}
    replyComposer
  />
</Story>

<Story
  name="Insert a linked conversation into reply"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surface = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      canvas.getByRole("button", { name: /Write the manual replica reset runbook actions/ }),
    );
    await userEvent.click(await surface.findByRole("menuitem", { name: "Insert into reply" }));
    await expect(
      await canvas.findByText(/Write the manual replica reset runbook/),
    ).toBeVisible();
    await expect(canvasElement.querySelector(".tiptap[contenteditable]")).toHaveFocus();
  }}
>
  <PostResourcesPlayground
    postId="post-resources-insert-conversation"
    mentions={[MENTIONS_CONVERSATION]}
    replyComposer
  />
</Story>
