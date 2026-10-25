import type { CompareFact, CompareMessage, CompareRow, CopySource } from "./types";

const HEADING_LINES = [
  "Turning what your team says into what happens next shouldn't take discipline.",
] as const;

const CONTRAST_HEADING_LINES = ["Talk like you do in Slack.", "Quit your second job."] as const;

export const COMPARE_COPY = {
  title: "Reintersect vs Slack for teams that build with agents",
  description:
    "In Slack, every decision turns into a doc, a ticket, a prompt, and an explanation for whoever missed it. See how Reintersect compares, and when to switch.",
  shareImageAlt:
    "The same team chat in Slack and Reintersect. Under the Slack chat, follow-up stacks up: Claude searching Slack, a Claude Code session, a pull request built on the old plan, a Linear issue, and private call notes. The Reintersect chat moves itself to Agreed, then Decided.",
  heading: HEADING_LINES.join(" "),
  headingLines: HEADING_LINES,
  intro:
    "In Slack, every decision turns into a Notion doc, a Linear ticket, a prompt for every agent, and an explanation for whoever missed it. You're never sure anyone heard you, teammates still get lost, and agents build the wrong thing anyway. Reintersect is team chat that keeps track of what you decide while you talk, so all of that goes away.",
  primaryCta: "Bring your Slack history",
  secondaryCta: "Talk to us",
  contrastHeading: CONTRAST_HEADING_LINES.join(" "),
  contrastHeadingLines: CONTRAST_HEADING_LINES,
  factsHeading: "Slack hears everything your team says and understands none of it.",
  tableHeading: "Somebody on your team does all of this today.",
  tableColumns: ["On Slack", "On Reintersect"],
  tableShowAll: (count: number) => `Show all ${count}`,
  tableShowLess: "Show less",
  addonsHeading: "Already patched Slack with Claude, Linear, or Notion?",
  addonsLine:
    "Each one works from the slice of chat somebody tagged, connected, or copied into it.",
  addonsColumns: ["Good at", "Still on you", "With Reintersect"],
  switchHeading: "Should you switch?",
  switchIfHeading: "Switch if",
  stayIfHeading: "Stay on Slack if",
  movingHeading: "Moving over",
  sourcesHeading: "Sources",
} as const;

export const COMPARE_THREAD: readonly CompareMessage[] = [
  {
    id: "ask",
    person: "maya",
    name: "Maya",
    time: "10:42 AM",
    text: "should we keep the product tour in onboarding?",
  },
  {
    id: "keep",
    person: "leo",
    name: "Leo",
    time: "10:43 AM",
    text: "keep it. people get lost on the board without it",
  },
  { id: "cut", person: "sam", name: "Sam", time: "10:45 AM", text: "ok but cut it to 3 steps" },
  { id: "deal", person: "maya", name: "Maya", time: "10:45 AM", text: "deal 👍" },
];

export const COMPARE_CONTRAST = {
  slack: {
    label: "Slack",
    channel: "#product",
    claude: {
      name: "Claude",
      question: "what did we decide about the onboarding tour?",
      searched: "Searched Slack for",
      searches: [
        { query: "onboarding tour", results: "14 results" },
        { query: "product tour steps", results: "9 results" },
        { query: "tour decision", results: "0 results" },
      ],
      answer:
        "I found conflicting messages: a five-step tour v2 in #design and 3 steps in #product. I can't tell which is final. You may want to confirm with your team.",
    },
    review: {
      title: "Add onboarding tour v2 (5 steps)",
      number: "#318",
      meta: "claude-code wants to merge into main",
      reviewer: "Sam",
      state: "requested changes",
      comment: "we agreed on 3 steps in #product??",
    },
    doc: {
      path: "Product / Onboarding decisions",
      title: "Onboarding decisions",
      meta: "Edited by Maya 3 weeks ago",
      line: "Product tour: 5 steps (v2)",
      commenter: "Leo",
      comment: "is this still current?",
    },
    ticket: {
      id: "ENG-412",
      title: "Update the product tour",
      state: "Todo",
      struck: "5 steps (v2)",
      description: "3 steps. Context in the #product thread from Tuesday and the Notion doc.",
      activity: [
        { id: "edit-3", kind: "edit", text: "Maya edited the description", time: "2m" },
        { id: "edit-2", kind: "edit", text: "Maya edited the description", time: "9m" },
        { id: "link", kind: "link", text: "Maya linked a Slack thread", time: "11m" },
      ],
      commenter: "Leo",
      comment: "which thread? there are like 4",
    },
    prompt: {
      name: "Claude Code",
      lead: "cut the onboarding tour to 3 steps. context:",
      pasted: "[Pasted text #1 +38 lines]",
      ask: "also search slack, we went back and forth",
      tool: "slack - search_messages (MCP)",
      calls: [
        { query: "onboarding tour", result: "14 messages" },
        { query: "tour steps final", result: "0 messages" },
      ],
      reply: "Going with tour v2 (5 steps) from #design.",
      followUp: "no. 3 steps. search #product again",
    },
    reminder: {
      name: "Slackbot",
      time: "4:00 PM",
      text: "Reminder: update the Notion doc, ENG-412 and the Claude Code prompt with the tour decision.",
      actions: ["Mark as complete", "Snooze"],
    },
    meeting: {
      from: "Invitation from Maya",
      title: "Quick sync: product tour",
      when: "Tomorrow · 10:00 – 10:30am",
      note: "Confirming what we decided on Tuesday",
      guests: ["maya", "leo", "sam", "priya"],
    },
    standup: {
      name: "Standup",
      badge: "APP",
      time: "9:00 AM",
      poster: "Maya",
      posted: "posted a daily update",
      answers: [
        {
          id: "yesterday",
          question: "What did you do yesterday?",
          answer: "Wrote up the tour decision for Notion, ENG‑412, CLAUDE.md and Claude Code",
        },
        {
          id: "today",
          question: "What will you do today?",
          answer: "Sync to confirm the tour decision",
        },
        {
          id: "blockers",
          question: "Anything blocking you?",
          answer: "Can't find the thread where we decided",
        },
      ],
    },
    granola: {
      folder: "My notes",
      date: "Tue",
      duration: "24m",
      title: "Product sync",
      lines: [
        { id: "tour", text: "Tour: keep it, fewer steps? Sam to confirm" },
        { id: "doc", text: "Maya to update the onboarding doc" },
        { id: "v2", text: "Not sure if v2 is still the plan" },
      ],
      sharing: "Only you can see these notes",
    },
    brain: {
      asker: "Leo",
      askTime: "11:02 AM",
      ask: "@company-brain how many steps is the product tour now?",
      name: "company-brain",
      badge: "APP",
      time: "11:02 AM",
      answer: "Most sources say 5 steps (tour v2).",
      sources: [
        {
          id: "notion",
          kind: "doc",
          label: "Onboarding decisions",
          quote: "5 steps (v2)",
          match: "92%",
        },
        {
          id: "design",
          kind: "chat",
          label: "#design · Sep 9",
          quote: "tour v2, five steps",
          match: "88%",
        },
        {
          id: "product",
          kind: "chat",
          label: "#product · Tue",
          quote: "ok but cut it to 3 steps",
          match: "61%",
        },
      ],
      synced: "Synced just now",
    },
    files: {
      title: "Source Control",
      commit: "update tour to 3 steps (again)",
      label: "Changes",
      changes: [
        { path: "CLAUDE.md", added: "+1", removed: "-1" },
        { path: "skills/onboarding/SKILL.md", added: "+2", removed: "-2" },
        { path: "brain/decisions.md", added: "+3", removed: "-0" },
      ],
      diffFile: "CLAUDE.md",
      removedLine: "- Product tour: 5 steps (v2)",
      addedLine: "+ Product tour: 3 steps",
    },
    thread: {
      title: "Thread",
      channel: "# product",
      ask: {
        name: "Priya",
        time: "Mon 9:12 AM",
        text: "hey quick q, are we keeping the product tour? 🙏",
      },
      count: "4 replies",
      replies: [
        {
          id: "maya-1",
          person: "maya",
          name: "Maya",
          time: "9:30 AM",
          text: "yes! we decided tuesday, it's in here somewhere",
        },
        {
          id: "priya-1",
          person: "priya",
          name: "Priya",
          time: "9:41 AM",
          text: "couldn't find it 😅 the 5 step one?",
        },
        {
          id: "maya-2",
          person: "maya",
          name: "Maya",
          time: "9:44 AM",
          text: "no, 3. ok I'll write it up properly",
        },
        {
          id: "leo-1",
          person: "leo",
          name: "Leo",
          time: "9:45 AM",
          text: "wait, is the notion doc wrong??",
        },
      ],
    },
    narration:
      "After the chat, someone asks Claude what was decided. It searches Slack three times, finds conflicting messages and can't say which is final. Someone pastes the thread into Claude Code and tells it to search Slack too. It goes with the older five-step tour v2, and its pull request for five steps has to be caught in review. Someone edits CLAUDE.md, an onboarding skill file and brain/decisions.md by hand to say three steps. The Notion page still says five steps. Maya edits the Linear ticket again and again, and Leo still can't tell which thread it means. The Granola notes from the sync are visible only to the person who took them and still say “fewer steps?”. The team's company-brain bot, synced a moment ago, finds Tuesday's message but still answers five steps, because the stale Notion page and the old #design post outrank it. Slackbot reminds Maya to update the doc, the ticket and the prompt, and a sync gets booked to confirm what was already decided. In the next morning's standup, Maya lists all of that as yesterday's work and names finding the thread as the blocker. On Monday Priya asks whether the tour is staying, Maya explains it again, and Leo finds out the Notion doc is wrong.",
    title: "Slack just stores messages.",
    note: "Turning “deal 👍” into a doc, a ticket, and a prompt is still up to you.",
  },
  reintersect: {
    label: "Reintersect",
    circle: "Product",
    conversation: "Onboarding tour",
    agreed: { after: "cut", label: "Moved to Agreed", note: "Nobody filed a ticket." },
    decision: {
      status: "Moved to Decided",
      title: "Keep the product tour, cut to three steps",
      summary:
        "Keep the tour in onboarding but cut it to three steps, because people get lost on the board without it.",
      eventTime: "10:46 AM",
      contributors: ["maya", "leo", "sam"],
      actionItems: [{ person: "sam", statement: "cut the product tour to three steps." }],
      context: {
        heading: "Why keep it",
        text: "People get lost on the board without the tour, but five steps is too many.",
        citedSpan: "people get lost on the board without it",
        citedMessageId: "keep",
      },
      alternatives: [
        {
          disposition: "Rejected",
          statement: "Keep the five-step tour (v2).",
          reason: "Sam wants it down to three steps.",
        },
      ],
      note: "Nobody wrote the doc.",
    },
    request: {
      person: "maya",
      name: "Maya",
      time: "10:46 AM",
      text: "do it",
      note: "Nobody wrote a prompt.",
    },
    work: {
      id: "run-onboarding-tour",
      startedBy: "maya",
      settings: {
        harness: "claudeCode",
        model: "Claude Opus 5.5",
        shortModel: "Opus 5.5",
        effort: "High",
      },
      stateLines: {
        starting: "Starting…",
        reading: "Reading the decision",
        done: "Opened PR #319.",
      },
      age: "10:46 AM",
      reply: { time: "10:46 AM", text: "On it. I'll cut the tour to three steps." },
      doing: { label: "Moved to Doing", time: "10:46 AM" },
      done: { label: "Moved to Done", time: "11:20 AM" },
      note: "Nobody briefed Claude Code.",
    },
    ask: { person: "priya", name: "Priya", time: "Mon", text: "are we keeping the product tour?" },
    answer: {
      text: "Yes, cut to three steps. People get lost on the board without it.",
      source: "Keep the product tour, cut to three steps",
      note: "Nobody explained it twice.",
    },
    narration:
      "Reintersect sorts the same chat into the Onboarding tour conversation and moves it to Agreed once Leo and Sam agree, so nobody files a ticket. Maya says deal and makes it a decision, Keep the product tour, cut to three steps, then tells @Reintersect to do it, with no prompt. The conversation moves to Doing and Reintersect replies that it'll cut the tour to three steps. Its Claude Code run already has the conversation and the decision, so nobody briefs it, and it opens a pull request for three steps. When Sam merges it, the conversation moves to Done. When Priya asks on Monday, the decision shows up under her question.",
    title: "Reintersect does the second job.",
    note: "The conversation is the doc, ticket, and prompt.",
    rest: "All the work you didn't have to do.",
  },
} as const;

export const COMPARE_FACTS: readonly CompareFact[] = [
  {
    id: "chat",
    title: "Slack has no idea what's going on.",
    body: "In Slite's survey, 56% of teams said their company knowledge sits in Slack threads. But a Slack message is only a name, a channel, and a timestamp, with nothing to say what got decided, who's doing what, what's blocked, or what changed since Tuesday. Linear and Notion only know what someone thought to write down, or to tell an agent to write down, and that copy is out of date as soon as the chat moves on.",
    sources: ["slite-company-brain"],
  },
  {
    id: "lockout",
    title: "Slack won't let anything else remember for you.",
    body: "Slack's API terms bar outside apps from storing or indexing messages, which cut Glean off in 2025. So every agent, Slackbot included, has to go through Slack's search and rebuild each answer from scratch. Claude in Slack gets by on notes it writes for each channel, and it can't full-text search its own past sessions.",
    sources: [
      "slack-api-terms",
      "reuters-glean",
      "slack-rts",
      "slackbot-rebuild",
      "claude-tag-memory",
    ],
  },
  {
    id: "upkeep",
    title: "Every workaround turns into everyone's job.",
    body: "A founder on Hacker News wrote up a Slack decision in Notion, shared the link, and two days later heard “oh, I didn't see that message.” In Slite's survey, 55% of teams that built their own company brain gave up, almost always over upkeep. When facts changed, an agent working from its own memory got 77% right, against 92% with the full history.",
    sources: ["hn-chat-gap", "slite-company-brain", "arxiv-supersede"],
  },
];

export const COMPARE_ROWS: readonly CompareRow[] = [
  {
    id: "catch-up",
    label: "Catching up on what you missed",
    cells: [
      { text: "You, scrolling every channel since Friday." },
      { text: "Tells you what needs you and what moved while you were away." },
    ],
  },
  {
    id: "late",
    label: "Joining a call late",
    cells: [
      { text: "You, asking someone to recap the first ten minutes." },
      { text: "Catches you up on what the room settled and asked before you joined." },
    ],
  },
  {
    id: "status",
    label: "Telling everyone where things stand",
    cells: [
      { text: "The whole team, at a daily standup." },
      {
        text: "Sets each conversation's status as you talk, including custom ones like “In review”.",
      },
    ],
  },
  {
    id: "asked",
    label: "Answering “didn't we already decide this?”",
    cells: [
      { text: "Whoever was there, every time someone asks." },
      { text: "Answers under the question and links the Decision." },
    ],
  },
  {
    id: "ticket",
    label: "Turning a thread into a doc and a ticket",
    cells: [
      { text: "You, or an agent you remembered to ask." },
      {
        text: "Drafts the Decision from the chat with its sources, and an agent files the ticket without a prompt.",
      },
    ],
  },
  {
    id: "stale-ticket",
    label: "Updating tickets when plans change",
    cells: [
      { text: "Someone, fixing tickets an agent filed from half a thread." },
      {
        text: "Nothing to update. Each conversation tracks its own status, with or without Linear.",
      },
    ],
  },
  {
    id: "stale-notes",
    label: "Fixing notes that went out of date",
    cells: [
      { text: "Whoever spots the stale line in CLAUDE.md or the wiki." },
      { text: "Replaces the old fact when someone says something newer." },
    ],
  },
  {
    id: "coding",
    label: "Briefing coding agents",
    cells: [
      { text: "You, pasting context into every session." },
      {
        text: [
          "Briefs ",
          { text: "Claude Code and Codex", target: "integrations-built-in" },
          " on what the team said and decided, and saves what they learn.",
        ],
      },
    ],
  },
  {
    id: "call",
    label: "Following up after a call",
    cells: [
      { text: "The host, turning the huddle canvas into tasks.", sources: ["slack-huddle-notes"] },
      { text: "Files each topic into its conversation, with next steps and open questions." },
    ],
  },
  {
    id: "promises",
    label: "Chasing what people said they'd do",
    cells: [
      { text: "You, with /remind and one more DM." },
      { text: "Reminds whoever promised on the due date." },
    ],
  },
  {
    id: "new-hire",
    label: "Getting a new hire up to speed",
    cells: [
      { text: "A senior teammate, for the first few weeks." },
      { text: "Explains the why to new hires, with links to where the team decided." },
    ],
  },
  {
    id: "usage",
    label: "Paying for AI",
    cells: [
      {
        text: "15 Slackbot messages a week on Business+, then Salesforce credits per action.",
        sources: ["slackbot-limits"],
      },
      { text: "Runs agents on the Claude or ChatGPT plan you already pay for." },
    ],
  },
  {
    id: "partners",
    label: "Working with partners",
    cells: [
      {
        text: "Your partners, each paying for Slack to share a channel.",
        sources: ["slack-connect-paid"],
      },
      { text: "Partners reply from Slack or Discord and pay nothing." },
    ],
  },
];

export const COMPARE_ADDONS: readonly CompareRow[] = [
  {
    id: "claude",
    label: "Claude in Slack",
    cells: [
      {
        text: "A shared @Claude in each channel that takes on tasks with your tools and code, and learns as it goes.",
      },
      {
        text: "Re-explaining anything outside its short notepad, since it can't search its own past sessions.",
        sources: ["claude-tag-sessions"],
      },
      {
        text: "Claude or Codex use the context graph to search every conversation, call, and Decision, and the whole team steers the run.",
      },
    ],
  },
  {
    id: "slackbot",
    label: "Slackbot",
    cells: [
      { text: "A personal agent that searches your whole Slack and calls MCP tools." },
      {
        text: "Rationing 15 messages a week on Business+, or paying Salesforce per action.",
        sources: ["slackbot-limits"],
      },
      {
        text: "Runs on your own Claude or ChatGPT plan. When your limits run out, a teammate can share their plan with you.",
      },
    ],
  },
  {
    id: "coding-bots",
    label: "Cursor or Devin in Slack",
    cells: [
      { text: "Starts a coding run from a Slack thread." },
      { text: "Pasting in whatever happened outside the thread, every run." },
      {
        text: "The run gets the conversation, its Decision, and every file, call, and linked PR, plus anything relevant from other circles.",
      },
    ],
  },
  {
    id: "linear",
    label: "Linear in Slack",
    cells: [
      {
        text: "@Linear files issues from a thread and syncs comments both ways.",
        sources: ["linear-slack"],
      },
      { text: "Remembering to tag @Linear. Anything nobody tags stays buried in the thread." },
      {
        text: "Syncs with Linear if you want, though you won't need it. Every conversation already tracks its own status.",
      },
    ],
  },
  {
    id: "notion",
    label: "Notion",
    cells: [
      { text: "Long docs, plus Notion AI search across a year of Slack on Business plans." },
      {
        text: "Editing the Notion page every time the team changes its mind in Slack. Notion AI can search Slack, but new messages take up to 3 hours to show up, and it only edits the page when someone asks.",
        sources: ["notion-slack-connector"],
      },
      {
        text: "Writes up what the team decided as you chat, and updates it when you change your mind.",
      },
    ],
  },
  {
    id: "memory",
    label: "Supermemory and other memory layers",
    cells: [
      { text: "Syncs Drive, Gmail, Notion, GitHub, and Granola into one memory." },
      {
        text: "Copying Slack decisions into a doc, since there's no Slack connector.",
        sources: ["supermemory-connectors"],
      },
      {
        text: "Learns from every message, call, and coding session as it happens. Change your mind in chat, and Claude Code and Codex have the new answer by their next prompt.",
      },
    ],
  },
  {
    id: "brain",
    label: "A company brain you built",
    cells: [
      { text: "Built your way, under your control." },
      {
        text: "Feeding and fixing it. Over half the teams that built one gave up because of the upkeep.",
        sources: ["slite-company-brain"],
      },
      { text: "Ask both the same question and see which one knows." },
    ],
  },
];

export const COMPARE_SWITCH = {
  switchIf: [
    "You ship with Claude Code or Codex, and briefing them is now the slow part.",
    "You change plans often, and somebody always finds out last.",
    "Someone updates Notion and Linear after every decision, and they're still out of date.",
    "You have meetings to confirm or rehash what you already decided in chat.",
    "One person spends their day catching everyone else up.",
    "New teammates stay lost for weeks.",
  ],
  stayIf: [
    "You need enterprise features we don't have yet.",
    "You're fine waiting on whoever writes the doc, files the ticket, and briefs the agent.",
  ],
} as const;

export const COMPARE_SOURCES: readonly CopySource[] = [
  {
    id: "slite-company-brain",
    label: "Slite, “Company brain statistics” (survey of 149 teams)",
    quote: "56% of teams admit company knowledge lives in Slack threads",
    href: "https://slite.com/learn/company-brain-survey-findings",
  },
  {
    id: "slack-api-terms",
    label: "Slack API Terms of Service",
    quote:
      "you may not create persistent copies, archives, indexes, or long-term data stores of other organizations' API Data",
    href: "https://slack.com/terms-of-service/api",
  },
  {
    id: "reuters-glean",
    label: "Reuters, “Salesforce blocks AI rivals from using Slack data”",
    quote:
      "Glean and other applications can no longer index, copy or store the data they access via the Slack API on a long-term basis",
    href: "https://www.reuters.com/business/salesforce-blocks-ai-rivals-using-slack-data-information-reports-2025-06-11/",
  },
  {
    id: "slack-rts",
    label: "Slack Real-Time Search API docs",
    quote: "You must not store or copy any of the data retrieved from this API",
    href: "https://docs.slack.dev/apis/web-api/real-time-search-api",
  },
  {
    id: "slackbot-rebuild",
    label: "Slack blog, “How we rebuilt Slackbot”",
    quote: "Slackbot can now attempt multiple related queries simultaneously",
    href: "https://slack.com/blog/productivity/how-we-rebuilt-slackbot",
  },
  {
    id: "claude-tag-memory",
    label: "Claude Tag docs, \u201cWhat Claude Tag remembers\u201d",
    quote:
      "Entries written weeks ago can describe a repository, owner, or convention that no longer exists.",
    href: "https://claude.com/docs/claude-tag/users/memory",
  },
  {
    id: "hn-chat-gap",
    label: "Hacker News, “How do you manage the gap between team chat and real work?”",
    quote: "Two days later I ask about it and someone says “oh, I didn't see that message.”",
    href: "https://news.ycombinator.com/item?id=47219084",
  },
  {
    id: "arxiv-supersede",
    label: "arXiv, “Supersede: Diagnosing and Training the Memory-Update Gap in LLM Agents”",
    quote:
      "replacing an agent’s full context with a bounded, self-maintained memory drops accuracy from 92% to 77% even on a frontier model",
    href: "https://arxiv.org/abs/2606.27472",
  },
  {
    id: "slack-huddle-notes",
    label: "Slack Help Center, huddle notes",
    quote: "will be shared in a canvas in the huddle thread",
    href: "https://slack.com/help/articles/31377193680019",
  },
  {
    id: "slackbot-limits",
    label: "Slack Help Center, “Slackbot limits and credit usage”",
    quote: "Each member of a Business+ workspace can send 15 messages to Slackbot per week",
    href: "https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage",
  },
  {
    id: "slack-connect-paid",
    label: "Slack Help Center, “Slack Connect guide”",
    quote: "each organization must be using a paid Slack plan",
    href: "https://slack.com/help/articles/115004151203-A-guide-to-Slack-Connect",
  },
  {
    id: "claude-tag-sessions",
    label: "Claude Tag docs, \u201cWhat Claude Tag remembers\u201d",
    quote: "it can\u2019t full-text search across them, so name a timeframe or topic",
    href: "https://claude.com/docs/claude-tag/users/memory",
  },
  {
    id: "linear-slack",
    label: "Linear docs, Slack integration",
    quote: "comments will stay in sync between Linear and Slack",
    href: "https://linear.app/docs/slack",
  },
  {
    id: "notion-slack-connector",
    label: "Notion Help, \u201cNotion AI connector for Slack\u201d",
    quote:
      "New messages may take up to 3 hours to be indexed by Notion AI before they appear in search results.",
    href: "https://www.notion.com/help/notion-ai-connectors-for-slack",
  },
  {
    id: "supermemory-connectors",
    label: "Supermemory docs, connectors",
    quote:
      "Supported connectors include Google Drive, Gmail, Notion, OneDrive, GitHub, Granola and Web Crawler",
    href: "https://supermemory.ai/docs/connectors/overview",
  },
];
