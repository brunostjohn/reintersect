import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_RELATIVE_TIME: ReadonlyArray<PromiseCase> = [
  {
    id: "sso-setup-doc",
    source: "dm",
    category: "relativeTime",
    day: W.tue,
    time: "10:00",
    lines: [
      { by: "mira", text: "when can I see the SSO setup doc?" },
      {
        by: "theo",
        text: "I'll have it to you by Friday",
        promise: { to: ["mira"], text: "Send Mira the SSO setup doc", due: W.fri },
      },
    ],
  },
  {
    id: "churn-analysis",
    source: "dm",
    category: "relativeTime",
    day: W.wed,
    time: "11:20",
    lines: [
      { by: "ada", text: "any ETA on the churn analysis?" },
      {
        by: "juno",
        text: "sending it over end of week",
        promise: { to: ["ada"], text: "Send Ada the churn analysis", due: W.fri },
      },
    ],
  },
  {
    id: "migration-plan",
    source: "call",
    category: "relativeTime",
    day: W.mon,
    time: "16:10",
    lines: [
      { by: "kai", text: "I need the migration plan before the infra sync" },
      {
        by: "noor",
        text: "I'll get it to you tomorrow morning",
        promise: { to: ["kai"], text: "Send Kai the migration plan", due: W.tue },
      },
    ],
  },
  {
    id: "sandbox-api-keys",
    source: "dm",
    category: "relativeTime",
    day: W.thu,
    time: "14:30",
    lines: [
      { by: "theo", text: "can you rotate the API keys for the sandbox?" },
      {
        by: "mira",
        text: "yep, I'll do it in a bit",
        promise: { to: ["theo"], text: "Rotate the sandbox API keys", softDue: W.thu },
      },
    ],
  },
  {
    id: "billing-refactor",
    source: "circleChat",
    category: "relativeTime",
    day: W.fri,
    time: "10:15",
    lines: [
      { by: "juno", text: "is the billing refactor happening?" },
      {
        by: "ada",
        text: "I'll pick it up next sprint",
        promise: { to: ["juno"], text: "Pick up the billing refactor" },
      },
    ],
  },
  {
    id: "seo-audit",
    source: "call",
    category: "relativeTime",
    day: W.fri,
    time: "15:00",
    lines: [
      { by: "noor", text: "the SEO audit is overdue" },
      {
        by: "kai",
        text: "I know, I'll finish it Monday",
        promise: { to: ["noor"], text: "Finish the SEO audit", due: W.nextMon },
      },
    ],
  },
  {
    id: "expense-report",
    source: "dm",
    category: "relativeTime",
    day: W.tue,
    time: "09:40",
    lines: [
      { by: "mira", text: "finance is chasing the expense report" },
      {
        by: "theo",
        text: "I'll submit it on the 20th",
        promise: { to: ["mira"], text: "Submit the expense report", due: W.nextTue },
      },
    ],
  },
  {
    id: "usage-dashboard-zeros",
    source: "dm",
    category: "relativeTime",
    day: W.wed,
    time: "13:00",
    lines: [
      { by: "ada", text: "the usage dashboard is showing zeros" },
      {
        by: "juno",
        text: "I'll have a fix up in two hours",
        promise: {
          to: ["ada"],
          text: "Fix the usage dashboard",
          due: W.wed,
          time: "15:00",
        },
      },
    ],
  },
  {
    id: "roadmap-slides",
    source: "dm",
    category: "relativeTime",
    day: W.thu,
    time: "09:15",
    lines: [
      { by: "kai", text: "can I get the roadmap slides today?" },
      {
        by: "noor",
        text: "they'll be in your inbox by EOD",
        promise: { to: ["kai"], text: "Send Kai the roadmap slides", due: W.thu },
      },
    ],
  },
  {
    id: "handover-notes",
    source: "dm",
    category: "relativeTime",
    day: W.tue,
    time: "17:45",
    lines: [
      { by: "theo", text: "I'm out from Thursday, who gets the handover notes?" },
      {
        by: "mira",
        text: "send them to me. I'll go through them first thing tomorrow",
        promise: { to: ["theo"], text: "Go through Theo's handover notes", due: W.wed },
      },
    ],
  },
  {
    id: "failing-import-job",
    source: "dm",
    category: "relativeTime",
    day: W.thu,
    time: "16:00",
    zones: { kai: "Asia/Tokyo", ada: "Europe/Dublin" },
    lines: [
      { by: "ada", text: "can you look at the failing import job when you're in?" },
      {
        by: "kai",
        text: "morning! I'll get it fixed by end of day today",
        atMinute: 420,
        promise: { to: ["ada"], text: "Fix the failing import job", due: W.fri },
      },
    ],
  },
  {
    id: "partner-call-summary",
    source: "dm",
    category: "relativeTime",
    day: W.wed,
    time: "21:00",
    zones: { noor: "Pacific/Auckland" },
    lines: [
      { by: "theo", text: "did the partner call happen?" },
      {
        by: "noor",
        text: "it did. I'll send you the summary tomorrow",
        promise: { to: ["theo"], text: "Send Theo the partner call summary", due: W.fri },
      },
    ],
  },
  {
    id: "contract-redlines",
    source: "dm",
    category: "relativeTime",
    day: W.fri,
    time: "01:30",
    zones: { juno: "America/Los_Angeles" },
    lines: [
      { by: "mira", text: "any update on the redlines?" },
      {
        by: "juno",
        text: "I'll get them back to you by Friday",
        promise: { to: ["mira"], text: "Send Mira the contract redlines", due: W.fri },
      },
    ],
  },
  {
    id: "logo-files",
    source: "dm",
    category: "relativeTime",
    day: W.mon,
    time: "11:00",
    lines: [
      { by: "ada", text: "do you have the new logo files?" },
      {
        by: "theo",
        text: "somewhere. I'll dig them out later today",
        promise: { to: ["ada"], text: "Send Ada the new logo files", due: W.mon },
      },
    ],
  },
  {
    id: "perf-report",
    source: "call",
    category: "relativeTime",
    day: W.thu,
    time: "15:00",
    lines: [
      { by: "kai", text: "when's the perf report coming?" },
      {
        by: "mira",
        text: "I'll have it for you next week",
        promise: { to: ["kai"], text: "Send Kai the perf report", softDue: W.nextFri },
      },
    ],
  },
  {
    id: "webhook-retry-flag",
    source: "dm",
    category: "relativeTime",
    day: W.wed,
    time: "18:40",
    lines: [
      { by: "juno", text: "the webhook retries are still off in prod" },
      {
        by: "noor",
        text: "I'll flip the flag tonight",
        promise: {
          to: ["juno"],
          text: "Turn the webhook retry flag on in prod",
          due: W.wed,
          time: "22:00",
        },
      },
    ],
  },
];
