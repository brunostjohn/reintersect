import type { SceneId } from "$lib/components/scenes/types";
import type { CopySegment } from "./types";

export const HERO_COPY = {
  headline: "Get back to building.",
  subtitle:
    "Team chat that doesn't break down at agent speed. Talk the way you do now, and go from discussed to shipped with the least amount of BS. The decision doc, the recap, and the agent's prompt write themselves.",
  narration:
    "A team chat in Reintersect. As people talk, each message is sorted into a conversation, and the Board shows where every conversation stands.",
} as const;

export const PILE_COPY = {
  heading: "In Slack, every “deal\u00a0👍” turns into all of this.",
  line: [
    "In Reintersect, the chat is the doc, the ticket, and the prompt. ",
    { text: "See the same chat in Slack and Reintersect", target: "compare-side-by-side" },
    ".",
  ],
  narration:
    "What one decision turns into in Slack: Claude searching Slack three times and still unsure, Claude Code working from a pasted thread, the same fact edited by hand in three files, a stale Notion page, a sync booked to confirm the decision, a pull request built on the old plan, a Linear issue edited again and again, call notes only one person can see, a Slackbot reminder to update the doc, the ticket, and the prompt, a company-brain bot giving the old answer, a standup where all of it counts as yesterday's work, and a thread where someone explains it all again.",
} as const;

export const SCENE_LABELS: Record<SceneId, string> = {
  hero: "sorting",
  knows: "spreadsheet",
  waiting: "catch-up",
  decision: "decision",
  agent: "agent",
  remembers: "memory",
  calls: "call",
};

export const CONTROL_COPY = {
  pause: "Pause",
  play: "Play",
  replay: (scene: string) => `Replay the ${scene} demo`,
  seek: (step: number, total: number) => `Go to step ${step} of ${total}`,
} as const;

export const SCENE_COPY = {
  knows: {
    heading: "Nobody has to ask around.",
    line: "Reintersect answers from what your team has shared, like a spreadsheet Sam posted days ago in another circle, so nobody waits on whoever knows.",
    narration:
      "Maya asks which onboarding steps people finish. Under her question, Reintersect answers with the numbers from Sam's spreadsheet, shared days earlier in another circle, and links to where it was posted.",
    slackLine:
      "Slackbot's memory is personal and updates weekly. Reintersect's context graph is designed to learn about the entire company and updates in real time.",
    slackFootnote:
      'Slack describes Slackbot memory as personal: it saves your preferences and topics from your conversations and checks for new activity weekly. Source: Slack Help Center, "Build your Slackbot memory", checked October 2026.',
    slackSourceHref: "https://slack.com/help/articles/52916888307091-Build-your-Slackbot-memory",
  },
  waiting: {
    heading: "No standup needed.",
    line: "Reintersect figures out who a conversation needs and assigns the right status to it, so you can start your morning with what needs you instead of a round of status updates.",
    narration:
      "Maya asks Sam to confirm, and the conversation shows Waiting on Sam. The next morning, Sam's catch-up shows one conversation waiting, and Sam confirms the numbers.",
  },
  decision: {
    heading: "You don't need to write a doc.",
    line: "When your team agrees on something, Reintersect writes it up for you. What you chose, what you passed on, and who's doing what stays with the conversation, so there's no Notion page to maintain.",
    narration:
      "Leo agrees to three steps, Reintersect offers to make it a decision, and Maya does. The decision lists what was chosen, the option that was turned down and why, and who does what next, with each line linked to its source.",
  },
  agent: {
    heading: "Skip the ticket, the prompt, and the meat proxying.",
    line: "Ask @Reintersect in the chat and your conversation becomes the prompt. Our context graph gives the agent what it needs to complete its task. You and the team steer it together in real time. All running on your own Claude or ChatGPT plan.",
    narration:
      "Maya asks Reintersect to cut the checklist to three steps. A run starts and the conversation moves to Doing. Leo and Sam add requests to the same run, and it comes back with a draft pull request. The conversation moves to Done.",
  },
  remembers: {
    heading: "New hires skip the walkthrough.",
    line: "Weeks later, Priya needs to know why onboarding only has three steps. Reintersect grabs the decision, Sam's numbers, and Leo's message from the context graph and explains them. Nobody needs to stop to catch her up.",
    narration:
      "Three weeks later, Priya, who is new, asks why onboarding has three steps. Reintersect answers with links to the decision, Sam's spreadsheet, and Leo's message.",
  },
  calls: {
    heading: 'No "circling back".',
    line: "As you talk, Reintersect will bring up what you already know, so everything can be sorted out on the call, and anything that needs doing can get sent to an agent with one tap.",
    narration:
      "Maya, Leo, Sam, and Priya are on a call in Product. Priya asks whether the product tour should be a fourth onboarding step, and Reintersect shows that the team settled on three steps on September 28. When Priya asks someone to check whether invited teammates should see the tip, Reintersect shows her ask with Do it, and Maya presses it so her agent takes it on. When Maya asks Leo for the tip by Friday, Reintersect reminds her she still owes him the annual plan wording, and when Sam says Linear connect is broken, it shows that 9 new workspaces couldn't connect today. As they talk, the Context panel lists what the call agreed and who does what. When the call ends, its card in the chat reads 2 agreed, 3 next steps, and 1 open question, and both topics file into their conversations, which move to Agreed.",
  },
} as const;

export const TESTIMONIAL_COPY = {
  label: "Konstantin Wohlwend’s experience with Reintersect",
  lead: "No one on our team has time to track all our iterations and micro decisions. Since moving to Reintersect, we noticed our conversations shifted from quick questions and repeating stuff to discussing bigger things",
  payoff: "because everyone (even Claude/Codex) was already on the same page.",
  attribution: "Konstantin Wohlwend, Founder & CEO, Hexclave (YC S24)",
} as const;

export const BENTO_SLACK_CARD = {
  id: "slack",
  title: "Bring your Slack history.",
  body: [
    "When you ",
    { text: "import from Slack", target: "compare" },
    " or Discord, Reintersect will read all your conversations and learn from them. By the time your team is here, all your channels and messages are here too. We'll structure them into threads and assign them the right statuses on day 1.",
  ],
} as const;

export const BENTO_CONNECT_CARD = {
  id: "connect",
  title: "Your partners don't have to switch with you.",
  body: "You can keep talking to your partners whether they're on Slack, Discord, or Reintersect. We'll still structure the conversations that you have and keep your agents in the loop.",
} as const;

export const BENTO_COPY = {
  heading: "Reintersect does everything you're already used to, and more.",
  cards: [
    BENTO_SLACK_CARD,
    BENTO_CONNECT_CARD,
    {
      id: "search",
      title: "Search literally everything.",
      body: "Find any conversation, decision, file, person, call, etc. Down to the page of a PDF or a cell of a spreadsheet. Everything is searched by meaning. Or just ask, and Reintersect will find it for you.",
    },
    {
      id: "agents",
      title: "Stop maintaining CLAUDE.md.",
      body: [
        { text: "Claude Code, Codex, Cursor, and OpenCode", target: "integrations-built-in" },
        " get your team's context graph without needing to search anything, so your agents already know about a fix your teammate found 15 minutes ago.",
      ],
    },
    {
      id: "dms",
      title: 'Replace "did you get to that?" with silence.',
      body: "Promises made in a DM show up next to their due date, so you both see what you still have to do. For anything you want the team to know about, you can just move some DMs to a circle.",
    },
    {
      id: "build",
      title: "Missing something? Ask for it.",
      body: "Reintersect can build the block, slash command, or message action you need and host it in your workspace, or you can write it yourself with the SDK. In developer preview.",
    },
    {
      id: "instant",
      title: "Feels instant.",
      body: "Messages, statuses, and reactions show up on every screen the moment anyone acts.",
    },
  ],
} as const;

export type BentoCardId = (typeof BENTO_COPY.cards)[number]["id"];

export const FAQ_COPY: {
  heading: string;
  items: readonly { question: string; answer: readonly CopySegment[] }[];
} = {
  heading: "Questions we get asked.",
  items: [
    {
      question: "Do we have to leave Slack?",
      answer: [
        "Eventually, because that's when Reintersect really pays off. But nobody has to switch on day one: ",
        { text: "bring your Slack history with you", target: "compare-moving" },
        ", keep talking to anyone still on Slack in a shared circle, and move the rest of your team when they're ready.",
      ],
    },
    {
      question: "We're a small team. Is this for us yet?",
      answer: [
        "Yes, and it's the easiest time to start. Small teams don't need standups or status docs yet, and Reintersect lets you grow without ever adding them.",
      ],
    },
    {
      question: "Isn't this just another chat app with Claude Tag?",
      answer: [
        "It looks like chat because that's how teams talk. Underneath, Reintersect builds a context graph from everything your team says and shares, so you and your agents start from what the company knows instead of whatever fits in one prompt.",
      ],
    },
    {
      question: "Which AI does it use?",
      answer: [
        "Reintersect sorts your chat and builds its context graph with its own models. Agents run on each person's own Claude or ChatGPT plan, with no markup from us, and you can connect more than one account so hitting a limit doesn't stop you.",
      ],
    },
    {
      question: "Does it replace Linear, GitHub, or Notion?",
      answer: [
        "Teams on Reintersect tend to stop opening Notion, and often Linear too, because the decisions and work live in chats and get copied to Linear/Notion after the fact. In case you don't, we ",
        { text: "sync Linear, GitHub, and Granola", target: "integrations-built-in" },
        " to the context graph with issues, pull requests, and meeting notes showing up live in conversations.",
      ],
    },
    {
      question: "How do we get in?",
      answer: [
        "It's invite only while we onboard every team ourselves. Sign up to join the waitlist, or use a code from a teammate who's already in. You can also ",
        { text: "talk to us", target: "talk" },
        ".",
      ],
    },
    {
      question: "Is it ready for a real team?",
      answer: [
        "Yes. Teams use it every day on the web, the Mac app, and iOS (in beta), with calls, Slack and Discord imports, and shared circles for people outside your team.",
      ],
    },
  ],
};

export const CLOSE_COPY = {
  heading: "Pick one thing to stop doing.",
  line: "Bring the two or three people you're building with and pick the meeting, doc, or prompt you're most tired of. See if you still need it a week from now.",
} as const;
