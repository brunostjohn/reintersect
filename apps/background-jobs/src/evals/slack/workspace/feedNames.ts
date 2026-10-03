import type { Array } from "effect";
import type { FeedName } from "#evals/slack/workspace/types";

export const GLOBAL_APP_FEEDS: Array.NonEmptyReadonlyArray<FeedName> = [
  { template: "alerts-prod", apps: ["Datadog", "PagerDuty"] },
  { template: "alerts-staging", apps: ["Datadog"] },
  { template: "github-notifications", apps: ["GitHub"] },
  { template: "status-page", apps: ["Statuspage"] },
  { template: "dependabot", apps: ["Dependabot"] },
  { template: "uptime", apps: ["Pingdom"] },
  { template: "sentry", apps: ["Sentry"] },
];

export const TECHNICAL_APP_FEEDS: Array.NonEmptyReadonlyArray<FeedName> = [
  { template: "alerts-{s}", apps: ["Datadog", "PagerDuty"] },
  { template: "{s}-alerts", apps: ["Datadog"] },
  { template: "sentry-{s}", apps: ["Sentry"] },
  { template: "ci-{s}", apps: ["CircleCI"] },
  { template: "pagerduty-{s}", apps: ["PagerDuty"] },
  { template: "datadog-{s}", apps: ["Datadog"] },
  { template: "github-{s}", apps: ["GitHub"] },
  { template: "{s}-notifications", apps: ["Jira Cloud", "GitHub"] },
  { template: "{s}-builds", apps: ["Buildkite"] },
  { template: "{s}-monitoring", apps: ["Grafana"] },
];

export const BUSINESS_APP_FEEDS: Array.NonEmptyReadonlyArray<FeedName> = [
  { template: "salesforce-{s}", apps: ["Salesforce"] },
  { template: "hubspot-{s}", apps: ["HubSpot"] },
  { template: "zendesk-{s}", apps: ["Zendesk"] },
  { template: "gong-{s}", apps: ["Gong"] },
  { template: "{s}-feed", apps: ["Zapier"] },
  { template: "{s}-notifications", apps: ["HubSpot"] },
  { template: "jira-{s}", apps: ["Jira Cloud"] },
  { template: "feed-{s}", apps: ["Zapier"] },
];

export const TECHNICAL_WEBHOOK_FEEDS: Array.NonEmptyReadonlyArray<FeedName> = [
  { template: "deploys", apps: ["Vercel"] },
  { template: "vercel-deploys", apps: ["Vercel"] },
  { template: "{s}-deploys", apps: ["GitHub Actions"] },
  { template: "deploys-{s}", apps: ["Argo CD"] },
  { template: "sentry-errors", apps: ["Sentry"] },
  { template: "{s}-errors", apps: ["Sentry"] },
  { template: "linear-updates", apps: ["Linear"] },
  { template: "{s}-linear", apps: ["Linear"] },
  { template: "github-prs", apps: ["GitHub"] },
  { template: "{s}-prs", apps: ["GitHub"] },
  { template: "{s}-releases", apps: ["GitHub Actions"] },
  { template: "stripe-events", apps: ["Stripe"] },
];

export const BUSINESS_WEBHOOK_FEEDS: Array.NonEmptyReadonlyArray<FeedName> = [
  { template: "form-submissions", apps: ["Zapier"] },
  { template: "new-signups", apps: ["Segment"] },
  { template: "{s}-signups", apps: ["Segment"] },
  { template: "churn-alerts", apps: ["ChurnZero"] },
  { template: "{s}-reviews-feed", apps: ["G2"] },
  { template: "typeform-{s}", apps: ["Typeform"] },
];

export const ALERT_APPS: Array.NonEmptyReadonlyArray<Array.NonEmptyReadonlyArray<string>> = [
  ["PagerDuty", "Datadog"],
  ["PagerDuty"],
  ["Opsgenie", "Grafana"],
  ["Sentry", "PagerDuty"],
  ["Datadog"],
];

export const HUMAN_ALERT_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "incidents",
  "oncall",
  "{s}-incidents",
  "{s}-oncall",
  "prod-issues",
  "{s}-firefighting",
  "{s}-escalations",
];

export const HUMAN_UPDATE_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "{s}-updates",
  "{s}-updates",
  "{s}-news",
  "weekly-{s}-updates",
];

export const COMPANY_UPDATE_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "company-notifications",
  "product-updates",
  "team-updates",
];

export const HELPER_BOTS: Array.NonEmptyReadonlyArray<string> = [
  "Geekbot",
  "Google Calendar",
  "Polly",
  "Donut",
  "Workflow Builder",
  "Loom",
];
