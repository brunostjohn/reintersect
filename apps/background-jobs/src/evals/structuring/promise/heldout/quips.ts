import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_QUIPS: ReadonlyArray<PromiseCase> = [
  {
    id: "freezer-door",
    source: "circleChat",
    category: "jokeIdiom",
    day: H.mon,
    time: "12:10",
    lines: [
      { by: "oskar", text: "who left the freezer door open over the weekend?" },
      {
        by: "pilar",
        text: "guilty. I promise I'll never go near that freezer again",
        decoy: true,
      },
    ],
  },
  {
    id: "rained-on-boxes",
    source: "dm",
    category: "jokeIdiom",
    day: H.tue,
    time: "10:15",
    lines: [
      { by: "saoirse", text: "I moved your boxes out of the rain" },
      { by: "tariq", text: "legend, I owe you a pint" },
    ],
  },
  {
    id: "council-permit",
    source: "circleChat",
    category: "jokeIdiom",
    day: H.wed,
    time: "11:25",
    lines: [
      { by: "uma", text: "the council says the permit will be here Friday" },
      { by: "wren", text: "I'll believe that when it's in my hand", decoy: true },
    ],
  },
  {
    id: "new-logo-verdict",
    source: "call",
    category: "jokeIdiom",
    day: H.thu,
    time: "16:20",
    lines: [
      { by: "zeno", text: "what did you make of the new logo?" },
      { by: "anouk", text: "I'll be frank, it looks like a potato", decoy: true },
    ],
  },
  {
    id: "short-till",
    source: "circleChat",
    category: "jokeIdiom",
    day: H.fri,
    time: "14:10",
    lines: [
      { by: "brigid", text: "the till is short again" },
      { by: "cosimo", text: "let me guess, exactly ten pounds", decoy: true },
    ],
  },
  {
    id: "foyer-repaint",
    source: "dm",
    category: "jokeIdiom",
    day: H.mon,
    time: "15:30",
    lines: [
      { by: "delphine", text: "can we repaint the whole foyer before the open day on Wednesday?" },
      {
        by: "emrys",
        text: "of course, I'll just whip round with a roller in my lunch break",
        decoy: true,
      },
    ],
  },
  {
    id: "late-delivery",
    source: "circleChat",
    category: "jokeIdiom",
    day: H.tue,
    time: "09:35",
    lines: [
      {
        by: "farid",
        text: "if that delivery turns up on time I'll eat my clipboard",
        decoy: true,
      },
    ],
  },
  {
    id: "fence-repair",
    source: "dm",
    category: "agentQuote",
    day: H.wed,
    time: "10:35",
    present: ["hallie"],
    lines: [
      {
        by: "greer",
        text: "Ivo's exact words were \"I'll have the fence mended by Sunday\". that was three Sundays ago",
        decoy: true,
      },
    ],
  },
  {
    id: "workshop-door-sign",
    source: "circleChat",
    category: "agentQuote",
    day: H.thu,
    time: "13:15",
    lines: [
      {
        by: "kenji",
        text: "the sign on the workshop door still says \"I'll be back in five minutes\". it's been there since June",
        decoy: true,
      },
    ],
  },
  {
    id: "booking-bot-replies",
    source: "circleChat",
    category: "agentQuote",
    day: H.fri,
    time: "10:20",
    lines: [
      {
        by: "lorcan",
        text: 'the booking bot keeps replying "I will confirm your slot shortly" and never does',
        decoy: true,
      },
    ],
  },
  {
    id: "fire-extinguisher-checks",
    source: "circleChat",
    category: "agentQuote",
    day: H.mon,
    time: "11:30",
    lines: [
      { by: "marisol", text: "who's checking the fire extinguishers this month?" },
      {
        by: "niamh",
        text: "Oskar said \"I'll do the ground floor\". I'll do the upstairs ones on Wednesday",
        promise: {
          to: ["marisol"],
          text: "Check the upstairs fire extinguishers",
          due: H.wed,
        },
      },
    ],
  },
  {
    id: "site-visit-photos",
    source: "circleChat",
    category: "agentQuote",
    day: H.tue,
    time: "14:00",
    lines: [
      {
        by: "pilar",
        text: "@Reintersect can you summarise yesterday's site visit?",
        mentions: ["reintersect"],
      },
      { by: "reintersect", text: "I'll post a summary of the site visit in a few minutes" },
      {
        by: "saoirse",
        text: "thanks. I'll add the photos to it tonight",
        promise: {
          to: [],
          maybeTo: ["pilar"],
          text: "Add the photos to the site visit summary",
          due: H.tue,
        },
      },
    ],
  },
];
