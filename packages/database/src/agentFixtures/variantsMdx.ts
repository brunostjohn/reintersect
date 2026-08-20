import { assistantMessage, messageTiming, stepStart, textPart } from "./messages";
import { variantId } from "./types";
import { FIXTURE_BASE_MS } from "./variantsTools";

const STEP_MS = 5200;

const MDX_BLOCKS: { name: string; text: string }[] = [
  {
    name: "badge.inline",
    text: 'Deploys are <Badge label="paused" variant="destructive" /> while the incident is open, and the staging lane stays <Badge label="green" /> the whole time.',
  },
  {
    name: "kbd.shortcuts",
    text: 'Press <Kbd keys="mod+K" /> to open the palette, then <Kbd keys="shift+enter" /> sends without closing the composer.',
  },
  {
    name: "button.primary",
    text: 'The failing check sits on the release PR, and the log points at the flaky retry.\n\n<Button href="https://github.com/reintersect/reintersect/pull/1024" label="Open PR #1024" />',
  },
  {
    name: "button.invalidHref",
    text: 'A hostile href degrades to plain text:\n\n<Button href="javascript:alert(1)" label="Never a button" />',
  },
  {
    name: "callout.titledWarning",
    text: '<Callout variant="warning" title="Rotate the key first">\nThe old key stays valid for **24 hours** after rotation, so revoke it explicitly:\n\n- [ ] rotate\n- [ ] revoke\n</Callout>',
  },
  {
    name: "callout.plainInfo",
    text: "Some context first, so the callout sits mid-response.\n\n<Callout>\nWorkspace exports include archived circles since the March release.\n</Callout>\n\nAnd a closing line after it.",
  },
  {
    name: "mix.inlineCluster",
    text: 'Ship gate: staging is <Badge label="green" />, the release checklist lives in <Mention type="circle" slug="design" />, and <Kbd keys="mod+shift+D" /> opens the deploy panel.',
  },
  {
    name: "card.titled",
    text: '<Card title="Rollout status" description="What changes for workspaces this week">\nExports now include archived circles, and admins get the new audit filters. The **beta flag** goes away on Friday.\n</Card>',
  },
  {
    name: "details.collapsed",
    text: 'The short answer: the retry backs off exponentially.\n\n<Details title="The full backoff math">\nEach attempt doubles the wait with jitter:\n\n- attempt 1: 1s\n- attempt 2: 2s\n- attempt 3: 4s\n</Details>',
  },
  {
    name: "steps.titled",
    text: '<Steps>\n<Step title="Create the branch">\nBranch from dev, never from main.\n</Step>\n<Step title="Run the checks">\nTypecheck first, then the affected package tests with `pnpm --filter`.\n</Step>\n<Step title="Open the PR">\nKeep it under 500 changed lines.\n</Step>\n</Steps>',
  },
  {
    name: "stats.deltas",
    text: 'The sprint at a glance:\n\n<Stats>\n<Stat label="Open PRs" value="14" />\n<Stat label="Cycle time" value="2.1d" delta="-18%" />\n<Stat label="Deploys" value="9" delta="+3" />\n<Stat label="Escaped bugs" value="2" delta="0" />\n</Stats>',
  },
  {
    name: "tabs.installCommands",
    text: 'Install the SDK with your package manager:\n\n<Tabs>\n<Tab label="pnpm">\n```bash\npnpm add @reintersect/sdk\n```\n</Tab>\n<Tab label="bun">\n```bash\nbun add @reintersect/sdk\n```\n</Tab>\n<Tab label="npm">\n```bash\nnpm install @reintersect/sdk\n```\n</Tab>\n</Tabs>',
  },
  {
    name: "suggestions.quickReplies",
    text: 'That covers the incident summary. Anything else?\n\n<Suggestions>\n<Suggestion label="Summarize the thread instead" />\n<Suggestion label="Draft a reply to the reporter" />\n<Suggestion label="List the open action items" />\n</Suggestions>',
  },
  {
    name: "gallery.thumbnails",
    text: 'The four desk options that fit the budget:\n\n<Gallery>\n<Image src="https://picsum.photos/seed/reidesk1/800/600" alt="Walnut standing desk" />\n<Image src="https://picsum.photos/seed/reidesk2/800/600" alt="White sit-stand desk" />\n<Image src="https://picsum.photos/seed/reidesk3/800/600" alt="Corner desk with shelving" />\n<Image src="https://picsum.photos/seed/reidesk4/800/600" alt="Compact oak desk" />\n</Gallery>',
  },
  {
    name: "image.single",
    text: 'The new landing hero draft:\n\n<Image src="https://picsum.photos/seed/reihero/1200/800" alt="Landing hero draft" width={1200} height={800} />',
  },
  {
    name: "image.disallowedScheme",
    text: 'An http image renders nothing below this line:\n\n<Image src="http://images.example.com/nope.jpg" alt="Never shown" />',
  },
  {
    name: "comparison.cards",
    text: 'Both fit the budget; the difference is the workflow:\n\n<Comparison>\n<Card title="Notion" description="Fastest to adopt">\nBest docs, weakest API limits.\n</Card>\n<Card title="Linear" description="Best for engineering">\nStrong API, opinionated workflow.\n</Card>\n</Comparison>',
  },
  {
    name: "faq.entries",
    text: '<FAQ>\n<Details title="Can I export archived circles?">\nYes — exports include them since the March release.\n</Details>\n<Details title="Who can see my drafts?">\nOnly you, until you post them.\n</Details>\n<Details title="Do mentions notify immediately?">\nThey batch into the digest unless the circle is muted.\n</Details>\n</FAQ>',
  },
  {
    name: "cta.deploy",
    text: 'Checks are green and the review landed.\n\n<CTA title="Ready to ship it?">\nOne click deploys the branch to staging with the current seed.\n\n<Button href="https://github.com/reintersect/reintersect/pull/1024" label="Deploy to staging" />\n</CTA>',
  },
  {
    name: "walkthrough.screenshots",
    text: '<Walkthrough>\n<Step title="Open the deploy panel">\nPress the rocket in the top bar.\n\n<Image src="https://picsum.photos/seed/reiwalk1/900/500" alt="Deploy panel button" />\n</Step>\n<Step title="Pick the staging lane">\nStaging is preselected when checks are green.\n\n<Image src="https://picsum.photos/seed/reiwalk2/900/500" alt="Lane picker" />\n</Step>\n</Walkthrough>',
  },
  {
    name: "mix.cardWithInline",
    text: '<Card title="Release gate">\nStaging is <Badge label="green" />, and <Kbd keys="mod+shift+D" /> opens the deploy panel once <Mention type="circle" slug="design" /> signs off.\n</Card>',
  },
  {
    name: "chart.bar",
    text: 'Deploy cadence for the last six weeks:\n\n<Chart kind="bar" title="Deploys per week" unit="deploys">\n<Point label="W27" value={4} />\n<Point label="W28" value={7} />\n<Point label="W29" value={6} />\n<Point label="W30" value={9} />\n<Point label="W31" value={5} />\n<Point label="W32" value={11} />\n</Chart>',
  },
  {
    name: "chart.line",
    text: '<Chart kind="line" title="p95 response time" unit="ms">\n<Point label="Mon" value={182} />\n<Point label="Tue" value={174} />\n<Point label="Wed" value={210} />\n<Point label="Thu" value={165} />\n<Point label="Fri" value={158} />\n</Chart>',
  },
  {
    name: "chart.area",
    text: 'Storage grew steadily all quarter:\n\n<Chart kind="area" title="Workspace storage" unit="GB">\n<Point label="May" value={118} />\n<Point label="Jun" value={131} />\n<Point label="Jul" value={149} />\n<Point label="Aug" value={163} />\n</Chart>',
  },
  {
    name: "chart.pie",
    text: 'Where the responses came from, with the long tail folded into Other:\n\n<Chart kind="pie" title="Responses by provider">\n<Point label="Claude" value={412} />\n<Point label="Codex" value={276} />\n<Point label="Gemini" value={98} />\n<Point label="Mistral" value={44} />\n<Point label="Llama" value={21} />\n<Point label="Qwen" value={13} />\n</Chart>',
  },
];

export const MDX_VARIANTS = MDX_BLOCKS.map(({ name, text }, index) => {
  const ordinal = index + 1;
  const id = variantId("mdx", ordinal);

  return {
    id,
    group: "mdx" as const,
    name: `mdx.${name}`,
    role: "assistant" as const,
    message: assistantMessage({
      id,
      parts: [stepStart(), textPart(text)],
      timing: messageTiming({
        startedAt: FIXTURE_BASE_MS + (40 + ordinal) * 60_000,
        steps: 1,
        stepMs: STEP_MS,
      }),
    }),
  };
});
