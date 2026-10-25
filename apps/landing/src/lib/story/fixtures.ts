import type {
  CircleId,
  ConversationId,
  PersonId,
  ReferenceId,
  SheetId,
  StoryAgentChat,
  StoryBoardCard,
  StoryCall,
  StoryCircle,
  StoryConversation,
  StoryDecision,
  StoryExternalCircle,
  StoryHint,
  StoryMessage,
  StoryNudge,
  StoryPaneThread,
  StoryPerson,
  StoryPresence,
  StoryPullRequest,
  StoryReference,
  StoryRun,
  StorySheet,
  StoryWhy,
} from "./types";
import fathomLogo from "$lib/assets/demo/fathom-logo.png?w=24;48;72;96;128&enhanced";
import leoAvatar from "$lib/assets/demo/leo-park.jpg?w=32;48;64;96;128;192;256&enhanced";
import mayaAvatar from "$lib/assets/demo/maya-chen.jpg?w=32;48;64;96;128;192;256&enhanced";
import samAvatar from "$lib/assets/demo/sam-rivera.jpg?w=32;48;64;96;128;192;256&enhanced";

export const WORKSPACE = { name: "Fathom", logo: fathomLogo } as const;

export const PEOPLE: Record<PersonId, StoryPerson> = {
  maya: { id: "maya", name: "Maya Chen", firstName: "Maya", role: "Product", avatar: mayaAvatar },
  leo: { id: "leo", name: "Leo Park", firstName: "Leo", role: "Design", avatar: leoAvatar },
  sam: { id: "sam", name: "Sam Rivera", firstName: "Sam", role: "Data", avatar: samAvatar },
  priya: { id: "priya", name: "Priya Shah", firstName: "Priya", role: "Growth", avatar: null },
};

export const CIRCLES: readonly StoryCircle[] = [
  { id: "general", name: "General", emoji: "💬" },
  { id: "product", name: "Product", emoji: "💜" },
  { id: "data", name: "Data", emoji: "📊" },
  { id: "design", name: "Design", emoji: "🎨" },
  { id: "engineering", name: "Engineering", emoji: "🧑‍💻" },
];

export const EXTERNAL_CIRCLES: readonly StoryExternalCircle[] = [
  {
    id: "kestrel-studio",
    peer: "Kestrel Studio",
    logo: "kestrel",
    name: "Kestrel Studio",
    source: "slack",
  },
  {
    id: "orbit-collective",
    peer: "Orbit Collective",
    logo: "orbit",
    name: "Orbit Collective",
    source: "discord",
  },
  {
    id: "northwind",
    peer: "Northwind",
    logo: "northwind",
    name: "Northwind",
    source: "reintersect",
  },
];

export const circleById = (id: CircleId) =>
  CIRCLES.find((circle) => circle.id === id) ?? CIRCLES[0];

export const PRESENCE: Partial<Record<PersonId, StoryPresence>> = {
  maya: "online",
  leo: "online",
  sam: "idle",
};

export const CONVERSATIONS: Record<ConversationId, StoryConversation> = {
  checklist: {
    id: "checklist",
    circle: "product",
    title: "Onboarding checklist",
    whereItStands: "Maya wants to cut the seven-step checklist; Leo says alerts bring people back.",
  },
  intercom: {
    id: "intercom",
    circle: "product",
    title: "Intercom imports timing out",
    whereItStands: "Sam's retrying the big workspaces with smaller pages.",
  },
  pricingFaq: {
    id: "pricingFaq",
    circle: "product",
    title: "Pricing page FAQ",
    whereItStands: "Leo needs the final wording for the annual plan question.",
  },
  changelog: {
    id: "changelog",
    circle: "product",
    title: "Weekly changelog on Fridays",
    whereItStands: "Everyone's in for a Friday changelog. Maya writes the first one.",
  },
  agencyTemplates: {
    id: "agencyTemplates",
    circle: "product",
    title: "Board templates for agencies",
    whereItStands: "Three templates first: client report, content calendar, roadmap.",
  },
  alertDigest: {
    id: "alertDigest",
    circle: "product",
    title: "Slack alert digest",
    whereItStands: "Reintersect is grouping alerts into one morning message.",
  },
  welcomeEmail: {
    id: "welcomeEmail",
    circle: "product",
    title: "Welcome email sends twice",
    whereItStands: "Fixed. A timeout no longer triggers a second send.",
  },
  linearConnect: {
    id: "linearConnect",
    circle: "product",
    title: "Linear connect failing",
    whereItStands: "New workspaces can't connect Linear since this morning.",
  },
  dropOff: {
    id: "dropOff",
    circle: "data",
    title: "Where new workspaces drop off",
    whereItStands: "Sam shared the w32 funnel: under 15% make it past the board.",
  },
  darkMode: {
    id: "darkMode",
    circle: "product",
    title: "Dark mode for the board",
    whereItStands: "Priya has mockups. Leo wants to try them on real boards first.",
  },
  mobilePush: {
    id: "mobilePush",
    circle: "product",
    title: "Push notifications for mentions",
    whereItStands: "Sam thinks mentions are enough for now. Maya wants replies too.",
  },
  docsRename: {
    id: "docsRename",
    circle: "product",
    title: "Help docs still say Spaces",
    whereItStands: "Priya is listing every page that still says Spaces.",
  },
  soc2: {
    id: "soc2",
    circle: "product",
    title: "SOC 2 questionnaire for Northwind",
    whereItStands: "Waiting on Sam for the data retention answers.",
  },
  calendarSync: {
    id: "calendarSync",
    circle: "product",
    title: "Calendar sync permissions",
    whereItStands: "Waiting on Leo to check what read-only access covers.",
  },
  churnInterviews: {
    id: "churnInterviews",
    circle: "product",
    title: "Churned workspace interviews",
    whereItStands: "Waiting on Priya to book the first five calls.",
  },
  publicRoadmap: {
    id: "publicRoadmap",
    circle: "product",
    title: "Public roadmap page",
    whereItStands: "Agreed to publish next quarter's themes, not dates.",
  },
  standupNotes: {
    id: "standupNotes",
    circle: "product",
    title: "Standup notes in the chat",
    whereItStands: "Agreed to drop the standup doc and post in Product instead.",
  },
  freePlanSeats: {
    id: "freePlanSeats",
    circle: "product",
    title: "Free plan stays at three seats",
    whereItStands: "Decided to keep three seats and revisit after the pricing test.",
  },
  iosBeta: {
    id: "iosBeta",
    circle: "product",
    title: "iOS beta for design partners",
    whereItStands: "Decided to send TestFlight invites to the five design partners.",
  },
  boardLoad: {
    id: "boardLoad",
    circle: "product",
    title: "Faster board loads for big workspaces",
    whereItStands: "Sam is paging cards in as you scroll.",
  },
  emptyStates: {
    id: "emptyStates",
    circle: "product",
    title: "Empty states for new circles",
    whereItStands: "Leo is drawing the first-run board.",
  },
  inviteCopy: {
    id: "inviteCopy",
    circle: "product",
    title: "Invite email copy",
    whereItStands: "Priya and Leo are trimming the invite to two lines.",
  },
  csvExport: {
    id: "csvExport",
    circle: "product",
    title: "CSV export for the board",
    whereItStands: "Shipped. Every lane exports with its filters.",
  },
  shortcutsSheet: {
    id: "shortcutsSheet",
    circle: "product",
    title: "Keyboard shortcuts sheet",
    whereItStands: "Shipped behind the question mark key.",
  },
  slackThreads: {
    id: "slackThreads",
    circle: "product",
    title: "Duplicate Slack threads on import",
    whereItStands: "Fixed. Imports keep one thread per conversation.",
  },
  billingTimezone: {
    id: "billingTimezone",
    circle: "product",
    title: "Billing emails in the right timezone",
    whereItStands: "Shipped. Receipts follow the workspace timezone.",
  },
  boardFilters: {
    id: "boardFilters",
    circle: "product",
    title: "Board filters remember your view",
    whereItStands: "Leo wants per-person defaults. Sam wants one shared view.",
  },
  zapier: {
    id: "zapier",
    circle: "product",
    title: "Zapier integration requests",
    whereItStands: "Priya counted eleven asks this month.",
  },
  kestrelSso: {
    id: "kestrelSso",
    circle: "product",
    title: "SSO for Kestrel Studio",
    whereItStands: "Waiting on Sam to scope SAML for agency seats.",
  },
  a11yAudit: {
    id: "a11yAudit",
    circle: "product",
    title: "Accessibility audit fixes",
    whereItStands: "Waiting on Leo to triage the contrast findings.",
  },
  weeklyDigest: {
    id: "weeklyDigest",
    circle: "product",
    title: "Weekly digest email",
    whereItStands: "Agreed to send it Monday mornings, opt-out by default.",
  },
  onboardingVideo: {
    id: "onboardingVideo",
    circle: "product",
    title: "Retire the old onboarding video",
    whereItStands: "Agreed to replace it with the board tip.",
  },
  officeHours: {
    id: "officeHours",
    circle: "product",
    title: "Office hours for design partners",
    whereItStands: "Agreed on Thursdays at 4, Maya hosts the first one.",
  },
  legacyKeys: {
    id: "legacyKeys",
    circle: "product",
    title: "Sunset the legacy API keys",
    whereItStands: "Decided to turn them off on December 1.",
  },
  lastReply: {
    id: "lastReply",
    circle: "product",
    title: "Board cards show the last reply",
    whereItStands: "Decided to show one line of the latest reply on every card.",
  },
  secondDesigner: {
    id: "secondDesigner",
    circle: "product",
    title: "Hire a second designer",
    whereItStands: "Decided to open the role next week.",
  },
  crossSearch: {
    id: "crossSearch",
    circle: "product",
    title: "Search across circles",
    whereItStands: "Sam is indexing every circle you belong to.",
  },
  releaseNotes: {
    id: "releaseNotes",
    circle: "product",
    title: "Release notes in the app",
    whereItStands: "Maya is drafting, Leo is building the panel.",
  },
  importProgress: {
    id: "importProgress",
    circle: "product",
    title: "Slack import progress bar",
    whereItStands: "Shipped. Imports show how many conversations are left.",
  },
  twoFactor: {
    id: "twoFactor",
    circle: "product",
    title: "Two-factor sign-in",
    whereItStands: "Shipped for every workspace.",
  },
  pricingPage: {
    id: "pricingPage",
    circle: "product",
    title: "New pricing page",
    whereItStands: "Shipped with the annual plan toggle.",
  },
  weeklyActives: {
    id: "weeklyActives",
    circle: "data",
    title: "Weekly active workspaces",
    whereItStands: "1,284 active last week, up 6%.",
  },
  signupSources: {
    id: "signupSources",
    circle: "data",
    title: "Where September signups came from",
    whereItStands: "Organic search brought 62%. Priya is pausing the podcast ads.",
  },
  trackingPlan: {
    id: "trackingPlan",
    circle: "data",
    title: "Event names for the new board",
    whereItStands: "board_created and board_viewed, added to the tracking plan.",
  },
  dashboardSlow: {
    id: "dashboardSlow",
    circle: "data",
    title: "Activation dashboard timing out",
    whereItStands: "Sam is moving the heavy queries to a nightly job.",
  },
  trialLength: {
    id: "trialLength",
    circle: "data",
    title: "14-day or 30-day trials",
    whereItStands: "Sam's split: 30-day trials convert at 18%, 14-day at 15%.",
  },
};

const text = (value: string) => ({ kind: "text", text: value }) as const;
const mention = (label: string) => ({ kind: "mention", label }) as const;
const reference = (id: ReferenceId) => ({ kind: "reference", reference: id }) as const;
const person = (id: PersonId) => ({ kind: "person", person: id }) as const;
const REINTERSECT = { kind: "reintersect" } as const;

export const DAY_LABELS = {
  yesterday: "Yesterday",
  today: "Today",
  tuesday: "Tuesday",
  monday: "Monday",
} as const;

export const PRODUCT_MESSAGES = {
  watched: {
    id: "m-watched",
    circle: "product",
    author: person("maya"),
    time: "2:04 PM",
    body: [
      text(
        "spent the morning in session replays of new workspaces. people connect a source, invite someone, and then just stop",
      ),
    ],
    conversation: "checklist",
  },
  sevenSteps: {
    id: "m-seven-steps",
    circle: "product",
    author: person("maya"),
    time: "2:04 PM",
    body: [text("7 steps is a lot before you've even seen a board tbh")],
    conversation: "checklist",
  },
  intercomTimeout: {
    id: "m-intercom-timeout",
    circle: "product",
    author: person("sam"),
    time: "2:05 PM",
    body: [text("intercom imports timing out again on the big workspaces 🙃")],
    conversation: "intercom",
  },
  alertsBringBack: {
    id: "m-alerts-bring-back",
    circle: "product",
    author: person("leo"),
    time: "2:06 PM",
    body: [text("tbf alerts and the extension are what get people back on day 2 😅")],
    conversation: "checklist",
    replyTo: "m-seven-steps",
  },
  lunch: {
    id: "m-lunch",
    circle: "product",
    author: person("leo"),
    time: "2:06 PM",
    body: [text("lunch at 1? ramen place")],
    conversation: null,
    reactions: [{ emoji: "🙋", people: ["sam", "maya"] }],
  },
  smallerPages: {
    id: "m-smaller-pages",
    circle: "product",
    author: person("sam"),
    time: "2:08 PM",
    body: [text("it's the ones with 10k+ contacts. retrying with smaller pages rn")],
    conversation: "intercom",
  },
  whichSteps: {
    id: "m-which-steps",
    circle: "product",
    author: person("maya"),
    time: "2:09 PM",
    body: [text("do we even know which steps people actually finish?")],
    conversation: "checklist",
    reactions: [{ emoji: "👀", people: ["leo"] }],
  },
  stillCurrent: {
    id: "m-still-current",
    circle: "product",
    author: person("maya"),
    time: "2:10 PM",
    body: [mention("@Sam"), text(" is this still current?")],
    conversation: "checklist",
  },
  pulledTuesday: {
    id: "m-pulled-tuesday",
    circle: "product",
    author: person("sam"),
    time: "9:41 AM",
    body: [text("yep pulled it tuesday, still good")],
    conversation: "checklist",
    replyTo: "m-still-current",
  },
  thenThree: {
    id: "m-then-three",
    circle: "product",
    author: person("maya"),
    time: "10:31 AM",
    body: [
      text("ok so three. "),
      mention("@Leo"),
      text(" which ones? you're redoing the card anyway"),
    ],
    conversation: "checklist",
  },
  worksForMe: {
    id: "m-works",
    circle: "product",
    author: person("leo"),
    time: "10:33 AM",
    body: [text("connect, board, invite. in that order. i'll redo the card tonight")],
    conversation: "checklist",
  },
  cutIt: {
    id: "m-cut-it",
    circle: "product",
    author: person("maya"),
    time: "10:44 AM",
    body: [mention("@Reintersect"), text(" can you cut it to those three? leo's order")],
    conversation: "checklist",
  },
  onIt: {
    id: "m-on-it",
    circle: "product",
    author: REINTERSECT,
    time: "10:44 AM",
    body: [text("On it. Starting from the decision.")],
    conversation: "checklist",
    replyTo: "m-cut-it",
  },
  done: {
    id: "m-done",
    circle: "product",
    author: REINTERSECT,
    time: "10:50 AM",
    body: [
      text(
        "Done. The checklist is three steps in Leo's order, and the board's empty state links the extension. PR is up:",
      ),
    ],
    conversation: "checklist",
    pullRequest: true,
  },
  whyThree: {
    id: "m-why-three",
    circle: "product",
    author: person("priya"),
    time: "9:12 AM",
    body: [
      mention("@Reintersect"),
      text(" why does onboarding only have 3 steps now? i'd have kept alerts tbh"),
    ],
    conversation: "checklist",
  },
  because: {
    id: "m-because",
    circle: "product",
    author: REINTERSECT,
    time: "9:12 AM",
    body: [
      reference("dropOff"),
      text(
        " showed under 15% of new workspaces made it past the board, so the team cut the checklist to three in ",
      ),
      reference("decision"),
      text(". Leo pushed back on cutting alerts in this "),
      reference("leoMessage"),
      text(
        ", then agreed once the numbers were in. Alerts live in settings now, and Maya checks activation again next week.",
      ),
    ],
    conversation: "checklist",
    replyTo: "m-why-three",
  },
} satisfies Record<string, StoryMessage>;

export const SENT_MESSAGES = {
  waiting: {
    id: "m-sent-waiting",
    circle: "product",
    author: person("maya"),
    time: "2:12 PM",
    body: [mention("@Leo"), text(" any chance the new card's ready by friday?")],
    conversation: "checklist",
  },
  smallTalk: {
    id: "m-sent-small-talk",
    circle: "product",
    author: person("maya"),
    time: "2:12 PM",
    body: [text("ramen was elite btw 🍜")],
    conversation: null,
  },
  newConversation: {
    id: "m-sent-new-conversation",
    circle: "product",
    author: person("maya"),
    time: "2:12 PM",
    body: [text("uh new workspaces can't connect linear since this morning 😬")],
    conversation: "linearConnect",
  },
} satisfies Record<string, StoryMessage>;

export const DATA_MESSAGES = {
  funnel: {
    id: "d-funnel",
    circle: "data",
    author: person("sam"),
    time: "4:12 PM",
    body: [text("here's w32 by step. falls off a cliff after the board 📉")],
    conversation: "dropOff",
    attachment: "funnel",
  },
} satisfies Record<string, StoryMessage>;

export const SHEET: StorySheet = {
  id: "funnel",
  fileName: "new-workspaces-w32.xlsx",
  extension: "XLSX",
  size: "22 KB",
  sheets: ["Steps", "Raw"],
  header: ["Step", "Started", "Finished", "Rate"],
  rows: [
    { step: "Connect a source", started: 412, finished: 375, rate: "91%" },
    { step: "Invite a teammate", started: 375, finished: 255, rate: "68%" },
    { step: "Create a board", started: 375, finished: 165, rate: "44%" },
    { step: "Set alerts", started: 165, finished: 23, rate: "14%" },
    { step: "Install the extension", started: 165, finished: 19, rate: "12%" },
    { step: "Import a CSV", started: 165, finished: 15, rate: "9%" },
    { step: "Schedule a report", started: 165, finished: 10, rate: "6%" },
  ],
  rawRows: [
    ["workspace", "created", "connected", "invited", "board"],
    ["ws_8f2a", "Mon", "yes", "yes", "no"],
    ["ws_91c4", "Mon", "yes", "no", "no"],
    ["ws_a07e", "Tue", "yes", "yes", "yes"],
    ["ws_b3d9", "Tue", "no", "no", "no"],
    ["ws_c55f", "Wed", "yes", "yes", "no"],
  ],
};

export const TRIALS_SHEET: StorySheet = {
  id: "trials",
  fileName: "trial-conversion-q3.csv",
  extension: "CSV",
  size: "3 KB",
  sheets: ["trial-conversion-q3"],
  header: ["Trial", "Started", "Paid", "Rate"],
  rows: [
    { step: "14-day self-serve", started: 486, finished: 63, rate: "13%" },
    { step: "14-day agency", started: 126, finished: 29, rate: "23%" },
    { step: "30-day self-serve", started: 431, finished: 65, rate: "15%" },
    { step: "30-day agency", started: 107, finished: 32, rate: "30%" },
  ],
  rawRows: [],
};

export const SHEETS: Record<SheetId, StorySheet> = { funnel: SHEET, trials: TRIALS_SHEET };

export const HINT: StoryHint = {
  messageId: "m-which-steps",
  answer: "Sam's w32 funnel: connect 91%, invite 68%, board 44%. Under 15% make it past the board.",
  sources: [{ glyph: "message", label: "Where new workspaces drop off", target: "d-funnel" }],
};

export const WHY_WAITING_ON_SAM: StoryWhy = {
  messageId: "m-still-current",
  status: "Waiting on Sam",
  setBy: "Set by Reintersect",
  time: "now",
};

export const WHY_WAITING_ON_LEO: StoryWhy = {
  messageId: "m-sent-waiting",
  status: "Waiting on Leo",
  setBy: "Set by Reintersect",
  time: "now",
};

export const CATCH_UP = { since: "Since your last visit", waitingOnYou: 1, newCount: 2 } as const;

export const BOARD: readonly StoryBoardCard[] = [
  {
    conversation: "checklist",
    phase: "discussing",
    people: ["maya", "leo"],
    time: "2m",
    minutesAgo: 2,
  },
  {
    conversation: "intercom",
    phase: "discussing",
    people: ["sam"],
    time: "now",
    minutesAgo: 0,
  },
  {
    conversation: "darkMode",
    phase: "discussing",
    people: ["priya", "leo"],
    time: "35m",
    minutesAgo: 35,
  },
  {
    conversation: "mobilePush",
    phase: "discussing",
    people: ["sam", "maya", "leo"],
    time: "2h",
    minutesAgo: 120,
  },
  {
    conversation: "docsRename",
    phase: "discussing",
    people: ["priya"],
    time: "4h",
    minutesAgo: 240,
  },
  {
    conversation: "boardFilters",
    phase: "discussing",
    people: ["leo", "sam"],
    time: "6h",
    minutesAgo: 360,
  },
  {
    conversation: "zapier",
    phase: "discussing",
    people: ["priya", "maya"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "pricingFaq",
    phase: "waiting",
    waitingOn: "maya",
    people: ["leo", "maya"],
    time: "1h",
    minutesAgo: 60,
  },
  {
    conversation: "soc2",
    phase: "waiting",
    waitingOn: "sam",
    people: ["priya", "sam"],
    time: "3h",
    minutesAgo: 180,
  },
  {
    conversation: "calendarSync",
    phase: "waiting",
    waitingOn: "leo",
    people: ["maya", "leo"],
    time: "5h",
    minutesAgo: 300,
  },
  {
    conversation: "churnInterviews",
    phase: "waiting",
    waitingOn: "priya",
    people: ["maya", "priya"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "kestrelSso",
    phase: "waiting",
    waitingOn: "sam",
    people: ["maya", "sam"],
    time: "2d",
    minutesAgo: 2880,
  },
  {
    conversation: "a11yAudit",
    phase: "waiting",
    waitingOn: "leo",
    people: ["priya", "leo"],
    time: "2d",
    minutesAgo: 2880,
  },
  {
    conversation: "changelog",
    phase: "agreed",
    people: ["maya", "leo", "sam"],
    time: "3h",
    minutesAgo: 180,
  },
  {
    conversation: "publicRoadmap",
    phase: "agreed",
    people: ["maya", "priya"],
    time: "6h",
    minutesAgo: 360,
  },
  {
    conversation: "standupNotes",
    phase: "agreed",
    people: ["leo", "sam", "maya", "priya"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "weeklyDigest",
    phase: "agreed",
    people: ["maya", "sam"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "onboardingVideo",
    phase: "agreed",
    people: ["priya", "leo"],
    time: "2d",
    minutesAgo: 2880,
  },
  {
    conversation: "officeHours",
    phase: "agreed",
    people: ["maya", "priya", "leo"],
    time: "3d",
    minutesAgo: 4320,
  },
  {
    conversation: "agencyTemplates",
    phase: "decided",
    people: ["leo", "maya"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "freePlanSeats",
    phase: "decided",
    people: ["maya", "sam"],
    time: "2d",
    minutesAgo: 2880,
  },
  {
    conversation: "iosBeta",
    phase: "decided",
    people: ["leo", "priya", "maya"],
    time: "3d",
    minutesAgo: 4320,
  },
  {
    conversation: "legacyKeys",
    phase: "decided",
    people: ["sam", "maya"],
    time: "4d",
    minutesAgo: 5760,
  },
  {
    conversation: "lastReply",
    phase: "decided",
    people: ["leo", "maya"],
    time: "4d",
    minutesAgo: 5760,
  },
  {
    conversation: "secondDesigner",
    phase: "decided",
    people: ["maya", "leo"],
    time: "5d",
    minutesAgo: 7200,
  },
  {
    conversation: "alertDigest",
    phase: "doing",
    people: ["sam"],
    time: "20m",
    minutesAgo: 20,
  },
  {
    conversation: "boardLoad",
    phase: "doing",
    people: ["sam", "leo"],
    time: "45m",
    minutesAgo: 45,
  },
  {
    conversation: "emptyStates",
    phase: "doing",
    people: ["leo"],
    time: "2h",
    minutesAgo: 120,
  },
  {
    conversation: "inviteCopy",
    phase: "doing",
    people: ["priya", "leo"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "crossSearch",
    phase: "doing",
    people: ["sam", "priya"],
    time: "3h",
    minutesAgo: 180,
  },
  {
    conversation: "releaseNotes",
    phase: "doing",
    people: ["maya", "leo"],
    time: "1d",
    minutesAgo: 1440,
  },
  {
    conversation: "welcomeEmail",
    phase: "done",
    people: ["sam", "leo"],
    time: "2d",
    minutesAgo: 2880,
  },
  {
    conversation: "csvExport",
    phase: "done",
    people: ["sam"],
    time: "3d",
    minutesAgo: 4320,
  },
  {
    conversation: "shortcutsSheet",
    phase: "done",
    people: ["leo"],
    time: "4d",
    minutesAgo: 5760,
  },
  {
    conversation: "slackThreads",
    phase: "done",
    people: ["sam", "maya"],
    time: "5d",
    minutesAgo: 7200,
  },
  {
    conversation: "importProgress",
    phase: "done",
    people: ["sam"],
    time: "1w",
    minutesAgo: 10_080,
  },
  {
    conversation: "twoFactor",
    phase: "done",
    people: ["sam", "maya"],
    time: "1w",
    minutesAgo: 11_520,
  },
  {
    conversation: "pricingPage",
    phase: "done",
    people: ["leo", "priya", "maya"],
    time: "2w",
    minutesAgo: 20_160,
  },
  {
    conversation: "billingTimezone",
    phase: "done",
    people: ["priya"],
    time: "6d",
    minutesAgo: 8640,
  },
];

export const SENT_BOARD_CARD: StoryBoardCard = {
  conversation: "linearConnect",
  phase: "discussing",
  people: ["maya"],
  time: "now",
  minutesAgo: 0,
};

export const NUDGE: StoryNudge = {
  conversation: "checklist",
  statement: "Cut the checklist to connect, board and invite. The other four move to settings.",
};

export const PANE_THREADS: Partial<Record<ConversationId, StoryPaneThread>> = {
  checklist: {
    earlier: [
      PRODUCT_MESSAGES.sevenSteps,
      PRODUCT_MESSAGES.alertsBringBack,
      PRODUCT_MESSAGES.whichSteps,
      PRODUCT_MESSAGES.stillCurrent,
    ],
    today: [
      PRODUCT_MESSAGES.pulledTuesday,
      PRODUCT_MESSAGES.thenThree,
      PRODUCT_MESSAGES.worksForMe,
    ],
  },
};

export const DECISION: StoryDecision = {
  title: "Cut the checklist to three steps",
  summary:
    "Keep connect a source, create a board and invite a teammate, in that order. The other four steps move to settings, and activation gets checked again in a month.",
  eventTime: "10:42 AM",
  contributors: ["maya", "leo", "sam"],
  actionItems: [
    { person: "sam", statement: "remove the four steps from the checklist." },
    { person: "maya", statement: "write the changelog and review activation in a month." },
  ],
  context: {
    heading: "Why three steps",
    text: "Under 15% of new workspaces make it past the board, so the later steps cost people more than they give.",
    citedSpan: "Under 15% of new workspaces make it past the board",
    citedMessageId: "d-funnel",
  },
  alternatives: [
    {
      disposition: "Rejected",
      statement: "Keep all seven and reorder them.",
      reason: "The drop-off is about count, not order.",
    },
  ],
};

export const RUN: StoryRun = {
  id: "run-checklist",
  startedBy: "maya",
  settings: {
    harness: "claudeCode",
    model: "Claude Opus 5.5",
    shortModel: "Opus 5.5",
    effort: "High",
  },
  stateLines: { starting: "Starting…", reading: "Reading the decision", done: "Done in 6m." },
  opening: "Starting from the decision: connect a source, create a board, then invite a teammate.",
  activities: [
    { id: "read", label: "Read the conversation and its Decision." },
    { id: "repo", label: "Opened fathom/app." },
    { id: "checklist", label: "Edited onboarding/checklist.ts.", diff: { added: 9, removed: 41 } },
    { id: "test", label: "Edited checklist.test.ts.", diff: { added: 12, removed: 20 } },
  ],
  result:
    "Updated the fixture to three items and linked the extension import from the board's empty state.",
  teammateMessages: [
    {
      id: "r-leo",
      person: "leo",
      text: "don't delete the fixture, just bump it to three items",
      reactions: [{ emoji: "🥳", people: ["sam"] }],
    },
    {
      id: "r-sam",
      person: "sam",
      text: "can the board's empty state link the extension import too?",
    },
  ],
};

export const PULL_REQUEST: StoryPullRequest = {
  repository: "fathom/app",
  number: 212,
  title: "Cut the onboarding checklist to three steps",
  description:
    "Cuts the checklist to connect, board, invite, in Leo's order. The board's empty state now links the extension import.",
  baseBranch: "main",
  headBranch: "reintersect/three-step-checklist",
  stateLine: "Draft · Checks passed",
  author: "maya",
};

export const REFERENCES: Record<ReferenceId, StoryReference> = {
  dropOff: { id: "dropOff", glyph: "conversation", label: "Where new workspaces drop off" },
  decision: {
    id: "decision",
    glyph: "decision",
    label: "Cut the checklist to three steps",
    preview: {
      title: "Cut the checklist to three steps",
      summary:
        "Keep connect a source, create a board and invite a teammate, in that order. The other four steps move to settings, and activation gets checked again in a month.",
    },
  },
  leoMessage: { id: "leoMessage", glyph: "message", label: "Message" },
  pullRequest: { id: "pullRequest", glyph: "message", label: "fathom/app #212" },
};

export const CALL: StoryCall = {
  id: "call-onboarding",
  circle: "product",
  title: "Onboarding check-in",
  startedBy: "maya",
  startedAt: "2:30 PM",
  duration: "18 min",
  people: ["maya", "leo", "sam", "priya"],
  lines: [
    { id: "l-tour", person: "priya", text: "Wait, should the product tour be step four?" },
    {
      id: "l-tip",
      person: "leo",
      text: "We kind of settled on three. Could the tour just be a tip on the board?",
    },
    {
      id: "l-invited",
      person: "priya",
      text: "Okay. Can someone check whether invited teammates should see the tip too?",
    },
    {
      id: "l-owner",
      person: "maya",
      text: "Yeah, let's do that. Leo, can you write the tip by Friday?",
    },
    {
      id: "l-linear",
      person: "sam",
      text: "Also, Linear connect is broken for new workspaces, so that goes first. I'll have it fixed by Thursday.",
    },
    { id: "l-email", person: "priya", text: "Cool, I'll pull the tour out of the welcome email." },
  ],
  echo: {
    kind: "settled",
    text: "Onboarding is three steps: connect, board, invite",
    observed: "Sep 28",
  },
  followUps: [
    {
      id: "f-wording",
      kind: "commitment",
      text: "You still owe Leo the annual plan wording",
      meta: "Due tomorrow",
      lineId: "l-owner",
    },
    {
      id: "f-linear",
      kind: "figure",
      text: "9 new workspaces couldn't connect Linear today",
      meta: "Linear connect failing",
      lineId: "l-linear",
    },
  ],
  request: { itemId: "i-invited", startedBy: "maya" },
  items: [
    {
      id: "i-tip",
      kind: "agreed",
      text: "The tour becomes a tip on the board, not a fourth step",
      lineId: "l-tip",
    },
    {
      id: "i-invited",
      kind: "ask",
      text: "Check if invited teammates should see the tip too",
      lineId: "l-invited",
    },
    {
      id: "i-tip-owner",
      kind: "action",
      owner: "leo",
      text: "Write the tour tip by Friday",
      lineId: "l-owner",
    },
    {
      id: "i-linear",
      kind: "agreed",
      text: "Fix Linear connect for new workspaces first",
      lineId: "l-linear",
    },
    {
      id: "i-linear-owner",
      kind: "action",
      owner: "sam",
      text: "Fix Linear connect by Thursday",
      lineId: "l-linear",
    },
    {
      id: "i-email",
      kind: "action",
      owner: "priya",
      text: "Take the tour out of the welcome email",
      lineId: "l-email",
    },
  ],
  recap: {
    headline: "The tour becomes a board tip, and Linear connect gets fixed first",
    overview:
      "Onboarding stays at three steps. Leo writes the tour tip by Friday, Sam fixes Linear connect for new workspaces by Thursday, and Priya takes the tour out of the welcome email.",
    agreed: 2,
    nextSteps: 3,
    openQuestions: 1,
  },
  topics: [
    { conversation: "checklist", phase: "agreed" },
    { conversation: "linearConnect", phase: "agreed" },
  ],
};

export const AGENT_CHATS: readonly StoryAgentChat[] = [
  { id: RUN.id, title: CONVERSATIONS.checklist.title },
  { id: "agent-changelog", title: "Friday changelog draft" },
  { id: "agent-intercom", title: "Intercom import retries" },
];
