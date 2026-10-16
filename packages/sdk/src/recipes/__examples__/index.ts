export interface RecipeExample {
  readonly recipe: string;
  readonly title: string;
  readonly description: string;
  readonly file: string;
  readonly test: string;
}

export const RECIPE_EXAMPLES: ReadonlyArray<RecipeExample> = [
  {
    recipe: "approval",
    title: "Approval",
    description:
      "Ask named approvers to approve or reject a request. Reject asks for confirmation, and either decision locks the block with a summary.",
    file: "approval.example.tsx",
    test: "approval.test.tsx",
  },
  {
    recipe: "poll",
    title: "Poll",
    description:
      "A single or multiple choice poll with live counts from Reintersect. Votes can be anonymous, and the creator closes the poll to announce the winner.",
    file: "poll.example.tsx",
    test: "poll.test.tsx",
  },
  {
    recipe: "rsvp",
    title: "RSVP",
    description:
      "Going, maybe or can't go, with a headcount, an optional capacity bar and organizer-only details and controls.",
    file: "rsvp.example.tsx",
    test: "rsvp.test.tsx",
  },
  {
    recipe: "checklist",
    title: "Checklist",
    description:
      "A shared list where anyone can check items off, with progress, a finished state and a guarded reset.",
    file: "checklist.example.tsx",
    test: "checklist.test.tsx",
  },
  {
    recipe: "deployment",
    title: "Deployment",
    description:
      "Show a deployment's steps and status as your pipeline pushes updates, with links to the release and logs, cancel and retry.",
    file: "deployment.example.tsx",
    test: "deployment.test.tsx",
  },
  {
    recipe: "incident",
    title: "Incident",
    description:
      "Track an incident from investigating to resolved, post updates from an inline form and resolve with a final summary.",
    file: "incident.example.tsx",
    test: "incident.test.tsx",
  },
  {
    recipe: "ticket",
    title: "Ticket",
    description:
      "A ticket card with status, priority, tags and assignee. Use it as an inserted block or as the block for links to your tracker.",
    file: "ticket.example.tsx",
    test: "ticket.test.tsx",
  },
  {
    recipe: "metrics-panel",
    title: "Metrics panel",
    description:
      "Headline metrics with trends and a chart. Several ranges show as tabs, and your app pushes fresh numbers when they change.",
    file: "metricsPanel.example.tsx",
    test: "metricsPanel.test.tsx",
  },
];

export const TESTING_EXAMPLES = [
  {
    title: "Test a block with the Promise kit",
    description:
      "createTestHost sends signed deliveries through your app's real router, records what your handlers push to Reintersect and checks every rendered tree for structure and limits. reintersect check runs the full validator when you're signed in; pass a validator option to run a stricter check in your tests.",
    file: "promise.example.test.tsx",
  },
  {
    title: "Test a block with Effect",
    description:
      "ReintersectTestHost.layer gives the same host as an Effect service. Deliveries run in the test fiber, so TestClock drives signatures, refresh on view and delivery dedupe, and failures compare as Exit values.",
    file: "effect.example.test.tsx",
  },
] as const;
