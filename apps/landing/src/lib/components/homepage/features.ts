import type { FeatureDefinition } from "./feature-types";

export const FEATURES: readonly FeatureDefinition[] = [
  {
    id: "readable-agents",
    section: "discuss",
    title: "Readable by agents.",
    summary: "Agents get the whole conversation, structure and all.",
    detail:
      "Every conversation reaches an agent as a structured document: headings, code blocks, mentions, files, and who said what, in the same JSX format the SDK writes. What your team wrote is exactly what the agent reads.",
  },
  {
    id: "threads",
    section: "discuss",
    title: "Everything happens in threads.",
    summary: "Replies stay attached to the conversation they answer.",
    detail:
      "Each conversation is its own thread. Replies stay in it, and you can reply to a reply, so a side question doesn’t derail the main one. Files and code go wherever they’re relevant.",
  },
  {
    id: "sync-engine",
    section: "discuss",
    title: "Backed by a sync engine.",
    summary: "The whole app feels instant, on every screen.",
    detail:
      "We spent a long time making Reintersect feel instant. Replies, reactions, and page changes show up the moment you act, on everyone’s screen. Those tiny half-second lags in chat apps that wear you down over a day aren’t a thing here.",
  },
  {
    id: "earlier-work",
    section: "discuss",
    title: "Find what you worked on before.",
    summary: "Related conversations show up while you write, intelligently found by meaning.",
    detail:
      "As you write about the checklist, Reintersect looks for conversations that mean something similar and shows them beside the composer. Open Sam’s funnel conversation, read what the team settled, and come back to a draft with nothing lost.",
  },
  {
    id: "compose-decision",
    section: "decide",
    title: "You decide. It writes.",
    summary: "Resolve it and Reintersect writes the Decision, reasons and next steps included.",
    detail:
      "Resolve the conversation when it’s ready. Reintersect gathers the replies, works out what was chosen and why, and composes the Decision with its alternatives and action items.",
  },
  {
    id: "alternatives",
    section: "decide",
    title: "Remember why you ruled it out.",
    summary: "Keep the alternatives and the reasons they didn’t become the plan.",
    detail:
      "The Decision lists the options the team discussed, marked chosen, rejected, or deferred, with the reason for each. Every reason links back to the reply it came from, so when someone asks why the team didn’t go wider, the answer is already written down.",
  },
  {
    id: "action-owners",
    section: "decide",
    title: "Next steps, with names attached.",
    summary: "Each next step has a name on it, and a link to where they said yes.",
    detail:
      "Reintersect reads the replies for commitments: someone volunteered, someone was assigned, or someone asked and got a yes. Each one becomes an action item with a name on it and a link to the reply. Nobody has to rewrite the conversation as a task list.",
  },
  {
    id: "find-decision",
    section: "decide",
    title: "Find what was decided.",
    summary: "Search for the outcome when the question comes up again.",
    detail:
      "When the checklist comes up again, search the workspace and the Decision comes back with the conversation it was composed from. Open it and the recorded choice, the reasoning, and the replies are on one screen.",
  },
  {
    id: "decision-history",
    section: "decide",
    title: "Update it without losing the history.",
    summary: "New replies produce a new version, and the earlier ones stay readable.",
    detail:
      "Sam adds a clarification about the extension, so Maya updates the Decision. Reintersect composes a new version from the new replies while the current one stays on screen for anyone reading it. The earlier version is kept, word for word.",
  },
  {
    id: "citations",
    section: "remember",
    title: "Back to the source.",
    summary: "Follow any quote in a Decision back to the reply it came from.",
    detail:
      "Click the drop-off number in the Decision and Sam’s original post opens, with the replies around it. Read the exchange as it happened, then step back to the Decision. Nobody has to reconstruct who said what.",
  },
  {
    id: "connections",
    section: "remember",
    title: "A Decision is a graph.",
    summary:
      "Goals, options, reasons, and actions are linked, so your agents can walk from one to the others.",
    detail:
      "Sam’s drop-off numbers, the choice to keep three steps, and Leo’s card are linked nodes in a graph. An agent picking up Leo’s card walks back to the choice and the numbers behind it.",
  },
  {
    id: "mcp",
    section: "remember",
    title: "Bring context over MCP.",
    summary: "Let other agents find your conversations and Decisions.",
    detail:
      "Connect Claude, Cursor, ChatGPT, or any MCP client to the workspace. It can search across circles, list conversations, and open one with its replies and Decision. The connection is read-only: it brings the record into your tools without changing anything here.",
  },
  {
    id: "subscriptions",
    section: "build",
    title: "The plan you already have.",
    summary:
      "Agents run on the Claude or ChatGPT plan you already pay for, with no markup from us.",
    detail:
      "Each member connects their own Claude or ChatGPT account, once. Your runs use your plan and its limits, Leo’s use his, and the agent conversation stays shared with the whole team. Reintersect never resells tokens, so there is no per-token bill and no markup.",
  },
  {
    id: "multiplayer",
    section: "build",
    title: "Make it multiplayer.",
    summary: "Agents here are multiplayer: your whole team can work in one run at once.",
    detail:
      "Leo sets the step order. Sam flags the test fixture. Both go into the same run, with their names on them, and the agent takes them into account as it works. Anyone with access can answer its questions or send it somewhere new.",
  },
  {
    id: "task-context",
    section: "build",
    title: "Starts in context.",
    summary: "The conversation and its Decision go with the task.",
    detail:
      "Start execution from the conversation and the agent has the replies and the Decision as its brief. It also has a sense of what you’ve been working on lately, so you rarely explain where things stand. The result is posted back into the conversation.",
  },
  {
    id: "connected-tools",
    section: "build",
    title: "Works with your tools.",
    summary: "It connects to the apps your team already uses.",
    detail:
      "It edits code, runs tests, and opens draft pull requests, files Linear issues, reads Figma files, and connects to hundreds of apps. It goes deeper with GitHub for pull requests and Linear for a Decision’s action items. Anything it makes comes back to the conversation.",
  },
  {
    id: "notifications",
    section: "supporting",
    title: "Catch up in one pass.",
    summary:
      "Everything reaches you, grouped so a busy conversation is one update, not a hundred pings.",
    detail:
      "Replies on the same conversation arrive as one notification with a short summary of what changed, so twelve replies are one thing to read. Follow the conversations you care about, switch a circle to relevant activity only, or mute it for a while.",
  },
  {
    id: "semantic-search",
    section: "supporting",
    title: "Find it without the exact words.",
    summary: "Search by meaning to get back to the conversation you have in mind.",
    detail:
      "Describe what you’re looking for the way you’d say it to a teammate. Search matches meaning as well as keywords across conversations, replies, people, and circles. Agents can search this way too, and open what they find.",
  },
  {
    id: "work-aware-agent",
    section: "supporting",
    title: "Skip the recap.",
    summary: "Ask about a project and the agent finds the conversations and Decisions itself.",
    detail:
      "Ask why the checklist is three steps now. The agent pulls up the Decision, Sam’s funnel post, and who took which step, and cites them in its answer. You never paste the backstory into a prompt.",
  },
  {
    id: "shared-connections",
    section: "supporting",
    title: "Connect once for the whole team.",
    summary: "An admin connects an app once and every agent conversation can use it.",
    detail:
      "Connect an app at the workspace level and it becomes a tool in every member’s agent conversations. Personal connections sit alongside shared ones. Only app connections are shared: each person’s Claude or ChatGPT plan stays their own.",
  },
  {
    id: "multiplayer-queue",
    section: "supporting",
    title: "Steer one agent as a team.",
    summary:
      "Everyone can line up the next request, reorder it, or send it now, while the agent works.",
    detail:
      "Sam adds the test fixture and Leo adds the step order while the agent works. Anyone with access can add an item, drag the queue into a new order, or send the next one now. Each item keeps the name of whoever added it.",
  },
  {
    id: "cloud-computer",
    section: "supporting",
    title: "Your agent’s own cloud computer.",
    summary: "It can do anything you’d do on a computer, and you don’t have to be there.",
    detail:
      "Every agent gets its own computer. It can turn an image into a PDF, run a script, install tools, or check out a repository and run the tests, without your laptop being open. Whatever it makes comes back to the conversation, ready to download.",
  },
  {
    id: "rich-responses",
    section: "supporting",
    title: "An answer you can explore.",
    summary: "Agent answers can come back as charts, comparisons, and details you can open.",
    detail:
      "Ask how the new checklist is doing and the agent can answer with a chart, a side-by-side comparison, or a file to download, each with links to the conversations it drew on. Teammates react and reply in the same shared conversation.",
  },
  {
    id: "shared-head-start",
    section: "supporting",
    title: "Start from a teammate’s conversation.",
    summary: "Copy a shared agent conversation and take it in your own direction.",
    detail:
      "Sam’s funnel conversation already has the numbers and the Decision in it, so Maya copies it, messages and attachments included, and asks for the changelog draft. The copy links back to the original, and Maya’s runs use Maya’s plan.",
  },
  {
    id: "sdk",
    section: "supporting",
    title: "Build something we haven’t.",
    summary: "A typed API and SDK, in the same JSX format agents read conversations in.",
    detail:
      "Read the workspace and write into it through a typed API, with content authored in JSX: headings, paragraphs, code, mentions, images, files. Agents read conversations in the same format, so they understand anything you publish. What you build from there is up to you.",
  },
];
