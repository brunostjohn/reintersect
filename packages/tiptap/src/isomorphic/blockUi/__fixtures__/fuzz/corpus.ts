import type { FuzzTheme } from "./types.ts";

export interface ThemeCorpus {
  readonly titles: ReadonlyArray<string>;
  readonly labels: ReadonlyArray<string>;
  readonly sentences: ReadonlyArray<string>;
  readonly values: ReadonlyArray<string>;
  readonly tags: ReadonlyArray<string>;
  readonly host: string;
}

export const THEMES: { readonly [Theme in FuzzTheme]: ThemeCorpus } = {
  deploy: {
    titles: [
      "Deploy web v2.4.0 to production",
      "api v3.1.2 promoted after canary",
      "Rollback of worker v1.9.8",
      "Preview ready for feat/review-tab",
    ],
    labels: ["Environment", "Commit", "Region", "Approve", "Roll back", "Promote", "Logs"],
    sentences: [
      "Promoted after a clean canary on iad1.",
      "Error rate held at 0.2% for the full 25% window.",
      "Built from main at 4f1c2e9 in 4 minutes 12 seconds.",
      "Functions deployed to three regions with no cold start regressions.",
    ],
    values: ["Production", "Staging", "iad1", "4f1c2e9", "38 deployed", "4m 12s"],
    tags: ["canary", "prod", "hotfix", "edge", "rollback"],
    host: "deploys.example.com",
  },
  incident: {
    titles: [
      "Invoice exports failing on the EU cluster",
      "Elevated 5xx on checkout",
      "Queue depth above threshold",
      "Resolved: login latency spike",
    ],
    labels: ["Severity", "Commander", "Status", "Acknowledge", "Escalate", "Runbook"],
    sentences: [
      "The export worker restarted 214 times before the rollback finished.",
      "Customers in Frankfurt saw timeouts between 09:00 and 11:30.",
      "Queue depth peaked at 18,402 jobs and is draining.",
      "Paging the on-call rotation for billing and payments.",
    ],
    values: ["SEV-2", "Investigating", "Mitigated", "18,402 jobs", "214 restarts"],
    tags: ["sev2", "billing", "eu-central", "customer-facing"],
    host: "status.example.com",
  },
  poll: {
    titles: [
      "Where should the offsite be?",
      "Which day works for the retro?",
      "Pick the next roadmap theme",
      "Lunch order for Friday",
    ],
    labels: ["Lisbon", "Dublin", "Berlin", "Monday", "Tuesday", "Vote", "Close poll"],
    sentences: [
      "Votes close on Friday at 17:00.",
      "Pick as many as you like.",
      "Seven people have answered so far.",
      "Results are visible to everyone in the circle.",
    ],
    values: ["7 votes", "3 options", "Closes Friday", "Anonymous"],
    tags: ["team", "offsite", "q4", "planning"],
    host: "polls.example.com",
  },
  ticket: {
    titles: [
      "ENG-1944 Review tab with line comments",
      "Bug: export drops the last row",
      "Support #8812 Cannot reset password",
      "Design review for the new composer",
    ],
    labels: ["Assignee", "Priority", "Labels", "Assign to me", "Close", "Open in Linear"],
    sentences: [
      "Repro: open any export with more than 500 rows and download as CSV.",
      "Customer reports the reset email never arrives on Outlook.",
      "Blocked on the API change landing in staging.",
      "Moved to In Review by Ada after the last push.",
    ],
    values: ["High", "In review", "Backlog", "ENG-1944", "3 days"],
    tags: ["bug", "p1", "ui", "agents", "needs-repro"],
    host: "linear.example.com",
  },
  metrics: {
    titles: [
      "Weekly product metrics",
      "p95 latency by region",
      "Signups and activation",
      "Cost report for October",
    ],
    labels: ["Latency", "Errors", "Signups", "Activation", "Spend", "Export"],
    sentences: [
      "Activation rose for the third week running.",
      "Latency improved after the cache rollout in us-east.",
      "Spend is tracking 8% under budget.",
      "Error budget remaining for the month: 62%.",
    ],
    values: ["120 ms", "0.2%", "1,204", "62%", "$18.4k", "-8%"],
    tags: ["weekly", "growth", "infra", "finance"],
    host: "metrics.example.com",
  },
};

export const PEOPLE = [
  "Ada Lovelace",
  "Grace Hopper",
  "Alan Turing",
  "Katherine Johnson",
  "Linus Torvalds",
  "Margaret Hamilton",
  "Bruno St John",
];

const LONG_WORD = "Supercalifragilisticexpialidocious";

export const CHAOS_STRINGS = {
  unbroken: [
    `${LONG_WORD}${LONG_WORD}${LONG_WORD}${LONG_WORD}`,
    "antidisestablishmentarianism_and_then_some_more_without_any_break_whatsoever",
    "dpl_01HZX3K9QW7M2N8P4R6T0V5Y1A3C5E7G9J2L4N6Q8S0U2W4Y6",
    "4f1c2e9a7b3d5f8e1c0a9b7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f",
    "https://example.com/a/really/deeply/nested/path/that/keeps/going/and/going?with=query&and=more&and=even_more#fragment",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  ],
  emoji: [
    "👩‍👩‍👧‍👦👨‍👨‍👦‍👦👩‍❤️‍💋‍👩",
    "🧑🏽‍💻🧑🏿‍🚀👩🏻‍🔬👨🏾‍🍳",
    "👍🏻👍🏼👍🏽👍🏾👍🏿",
    "🏳️‍🌈🏴‍☠️❤️‍🔥🫱🏼‍🫲🏿",
    "🇯🇵🇺🇸🇬🇧🇮🇪🇵🇹",
  ],
  scripts: [
    "東京リージョンへのデプロイが完了しました",
    "数据库迁移失败，请稍后重试",
    "배포가 성공적으로 완료되었습니다",
    "تم نشر الإصدار الجديد بنجاح على الخادم",
    "הפריסה הושלמה בהצלחה לכל האזורים",
    "Deploy פריסה v2.4.0 تم الدفع done 完了",
    "‮txet desrever‬ then normal",
  ],
  marks: ["Z̴̢̛a̸̧͝l̷̨̛g̶̢̛o̵̧͘", "é̂̃̄̅̆̇̈̉̊̋̌", "กิ๊๊๊๊๊๊"],
  invisible: [
    "​​​",
    "⠀⠀⠀⠀",
    "ㅤ",
    "a​b​c​d​e​f",
    "zero⁠width⁠joiner⁠run",
    "soft­hyphen­everywhere­in­this­word",
  ],
  tiny: ["x", "W", "…", "%", "0", "🫠", "ﷺ"],
  numbers: [
    "-9,223,372,036,854,775,808",
    "1.7976931348623157e+308",
    "0.000000000001",
    "NaN",
    "-0",
    "999,999,999,999,999",
  ],
  markup: [
    "<script>alert(1)</script>",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the corpus probes literal template syntax in user text
    "{{template}} ${injection} %s %d",
    "&amp;&lt;&gt;&quot;",
    "**not bold** _not italic_ `not code`",
    "line one\nline two\nline three",
    "tab\tseparated\tvalues",
    "   padded on both sides   ",
  ],
};

export type ChaosKind = keyof typeof CHAOS_STRINGS;
