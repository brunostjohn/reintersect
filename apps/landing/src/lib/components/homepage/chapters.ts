import type { ChapterDefinition } from "./types";

export const CHAPTERS: readonly ChapterDefinition[] = [
  {
    id: "discuss",
    label: "Discuss",
    title: "Think together, with the details in place.",
    introduction:
      "Whatever you’re working on gets its own conversation, with the people who need to see it. As you write, Reintersect finds earlier conversations about the same thing, by meaning, and shows them beside your draft.",
    description:
      "Maya starts a conversation about the onboarding checklist. As she types, Sam’s earlier funnel conversation appears and she opens it before posting. Leo pushes back, Maya asks for numbers, Sam posts them, and Maya calls it.",
  },
  {
    id: "decide",
    label: "Decide",
    title: "Keep the decision. Skip the separate document.",
    introduction:
      "Your team does the thinking. When the conversation is settled, resolve it, and Reintersect writes the Decision: what you chose, why, and who does what next.",
    description:
      "Maya resolves the conversation. Reintersect gathers the context and publishes the Decision to cut the checklist to three steps, with an owner on each action item.",
  },
  {
    id: "remember",
    label: "Remember",
    title: "The reasoning stays with the decision.",
    introduction:
      "Every quote in a Decision links to the reply it came from, so you can read the thinking where it happened. When something changes, the Decision updates and the earlier version stays.",
    description:
      "A citation opens Sam’s original funnel post. Sam adds a clarification about the browser extension, and Update composes a new version of the Decision while the existing one stays on screen.",
  },
  {
    id: "build",
    label: "Build together",
    title: "The whole team works with the same agent.",
    introduction:
      "Put the Decision to work with an agent that already knows the conversation. Teammates keep adding to the same run, and the result comes back to the conversation it started from.",
    description:
      "An agent starts from the Decision. Leo and Sam add requests while it runs. The agent removes the four steps, updates the tests, exports the completion numbers, and returns a draft PR to the conversation for review.",
  },
];
