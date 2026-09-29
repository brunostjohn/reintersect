import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import type { PollResponse } from "./types";

export const POLL_STORY_ATTRS: PollAttrs = {
  id: "poll-story",
  question: "When should we do the team demo?",
  options: [
    { id: "monday", label: "Monday morning" },
    { id: "wednesday", label: "Wednesday afternoon" },
    { id: "friday", label: "Friday afternoon" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: true,
};

export const POLL_STORY_RESPONSES: PollResponse[] = [
  { memberId: "ada", name: "Ada Lovelace", optionId: "monday" },
  { memberId: "grace", name: "Grace Hopper", optionId: "wednesday" },
  { memberId: "alan", name: "Alan Turing", optionId: "monday" },
];
