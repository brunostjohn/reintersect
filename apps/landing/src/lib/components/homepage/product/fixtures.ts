import type { DemoPerson, DemoReply } from "./types";

export const MAYA = { id: "example-maya", name: "Maya Chen" } satisfies DemoPerson;
export const LEO = { id: "example-leo", name: "Leo Park" } satisfies DemoPerson;
export const SAM = { id: "example-sam", name: "Sam Rivera" } satisfies DemoPerson;
export const PEOPLE = [MAYA, LEO, SAM];
export const TITLE = "Our onboarding checklist is too long";
export const QUESTION =
  "Watched a bunch of new workspaces this week. People connect a source, invite someone, then stop. Seven steps is a lot before you’ve seen a single board. What if we cut it to three and move the rest into settings?";
export const SOURCE_TITLE = "Where new workspaces drop off";
export const SOURCE_TEXT =
  "Connect a source 91%, invite 68%, create a board 44%. After the board, under 15%.";
export const REPLIES = [
  {
    id: "design",
    author: LEO,
    timestamp: "12m",
    text: "Alerts and the extension bring people back on day two 😅 Do we even know which steps get finished?",
    reactions: [{ emoji: "👀", count: 2 }],
  },
  {
    id: "engineering",
    author: SAM,
    timestamp: "8m",
    text: "Posted them Tuesday. Connect 91%, invite 68%, board 44%. Everything after is under 15%, people never get there.",
    reactions: [{ emoji: "🙏", count: 2 }],
  },
  {
    id: "product",
    author: MAYA,
    timestamp: "2m",
    text: "Then it’s three: connect, invite, board. Leo, the card? I’ll do the changelog and we check again in a month.",
    reactions: [{ emoji: "✅", count: 2 }],
  },
] satisfies DemoReply[];
export const SOURCE_REPLIES = [
  {
    id: "source-agreement",
    author: MAYA,
    timestamp: "Tuesday",
    text: "Oh this is exactly what I needed. Can the funnel view show it per step?",
    reactions: [{ emoji: "❤️", count: 1 }],
  },
] satisfies DemoReply[];
export const CITATIONS = {
  engineering: {
    title: SOURCE_TITLE,
    author: SAM,
    timestamp: "Tuesday",
    action: "posted",
    text: SOURCE_TEXT,
  },
  design: { title: TITLE, ...REPLIES[0], action: "replied" },
};
export const DECISION_TITLE = "Cut the checklist to three steps";
export const DECISION_SUMMARY =
  "Keep connect a source, invite a teammate, and create a board. The other four steps move to settings, and activation gets checked again in a month.";
export const CHECKLIST = [
  { owner: LEO, text: "Redesign the checklist card for three steps.", source: "design" },
  { owner: SAM, text: "Remove the four steps from the checklist.", source: "engineering" },
  {
    owner: MAYA,
    text: "Write the changelog and review activation in a month.",
    source: "product",
  },
];
