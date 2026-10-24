import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_NOT_OWED: ReadonlyArray<PromiseCase> = [
  {
    id: "office-arrival",
    source: "dm",
    category: "informal",
    day: W.tue,
    time: "08:50",
    lines: [
      { by: "kai", text: "are you coming into the office today?" },
      { by: "ada", text: "yep, I'll be there in 20, just parking", decoy: true },
    ],
  },
  {
    id: "standup-big-room",
    source: "circleChat",
    category: "informal",
    day: W.wed,
    time: "09:25",
    lines: [
      { by: "theo", text: "standup is in the big room today" },
      { by: "juno", text: "omw, I'll be there in five", decoy: true },
    ],
  },
  {
    id: "workshop-at-noors",
    source: "dm",
    category: "informal",
    day: W.thu,
    time: "17:10",
    lines: [
      { by: "mira", text: "the workshop is at Noor's place tomorrow at 10" },
      { by: "theo", text: "great, I'll swing by a bit before 10", decoy: true },
    ],
  },
  {
    id: "late-night-wrap",
    source: "dm",
    category: "informal",
    day: W.mon,
    time: "22:40",
    lines: [
      { by: "kai", text: "sorry, it's late here and my brain has stopped working" },
      {
        by: "ada",
        text: "no worries at all, I'll let you get back to your evening, night!",
        decoy: true,
      },
    ],
  },
  {
    id: "retro-wrap-up",
    source: "circleChat",
    category: "informal",
    day: W.fri,
    time: "16:30",
    lines: [
      { by: "mira", text: "that's everything for the retro, thanks all" },
      { by: "noor", text: "cool, I'll leave you all to it, have a good weekend", decoy: true },
    ],
  },
  {
    id: "train-home-article",
    source: "dm",
    category: "informal",
    day: W.wed,
    time: "18:05",
    lines: [
      { by: "kai", text: "here's the article about pricing pages I mentioned at lunch" },
      { by: "ada", text: "thanks! I'll read it on the train home", decoy: true },
    ],
  },
  {
    id: "design-channel-invite",
    source: "circleChat",
    category: "informal",
    day: W.tue,
    time: "13:15",
    lines: [
      { by: "ada", text: "can someone add Noor to the design channel?" },
      { by: "kai", text: "let me add her... done, she's in", decoy: true },
    ],
  },
  {
    id: "export-button-again",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.thu,
    time: "11:40",
    lines: [
      { by: "theo", text: "the export button is broken again" },
      {
        by: "kai",
        text: "classic. I'll add it to the list of things we fix in 2030",
        decoy: true,
      },
    ],
  },
  {
    id: "bigger-logo-again",
    source: "dm",
    category: "jokeIdiom",
    day: W.mon,
    time: "14:20",
    lines: [
      { by: "juno", text: "marketing wants the logo bigger. again." },
      { by: "mira", text: "sure, I'll make it fill the entire screen, why not", decoy: true },
    ],
  },
  {
    id: "autosave-draft-wipe",
    source: "circleChat",
    category: "intention",
    day: W.wed,
    time: "15:50",
    lines: [
      { by: "ada", text: "autosave wiped my draft again" },
      {
        by: "theo",
        text: "that's it, I'm going to rip autosave out of the editor entirely",
        decoy: true,
      },
    ],
  },
  {
    id: "red-build-third-time",
    source: "dm",
    category: "intention",
    day: W.thu,
    time: "16:15",
    lines: [
      { by: "noor", text: "the build is red again, third time today" },
      {
        by: "kai",
        text: "honestly I'm gonna delete the whole test suite at this point",
        decoy: true,
      },
    ],
  },
  {
    id: "onboarding-copy-length",
    source: "dm",
    category: "intention",
    day: W.tue,
    time: "12:05",
    lines: [
      { by: "ada", text: "the onboarding copy still feels long to me" },
      { by: "juno", text: "hm, I'll have a go at trimming it at some point", decoy: true },
    ],
  },
  {
    id: "search-ranking-weights",
    source: "circleChat",
    category: "intention",
    day: W.fri,
    time: "10:30",
    lines: [
      { by: "kai", text: "search ranks old threads way too high" },
      {
        by: "noor",
        text: "I'll have a play with the weights at some point, no idea if it'll help",
        decoy: true,
      },
    ],
  },
  {
    id: "call-whiteboard",
    source: "call",
    category: "callNoise",
    day: W.mon,
    time: "13:00",
    lines: [
      { by: "kai", text: "the call notes keep losing the diagrams we sketch" },
      {
        by: "theo",
        text: "you know what, one day I'll build a proper whiteboard into the call screen, that would be amazing",
        decoy: true,
      },
      { by: "kai", text: "ha, that would be cool" },
    ],
  },
  {
    id: "stay-in-touch",
    source: "call",
    category: "callNoise",
    day: W.thu,
    time: "15:30",
    lines: [
      { by: "theo", text: "great chatting, let's stay in touch" },
      { by: "mira", text: "for sure, I'll add you on LinkedIn", decoy: true },
    ],
  },
  {
    id: "hello-to-juno",
    source: "call",
    category: "callNoise",
    day: W.fri,
    time: "09:00",
    lines: [
      { by: "kai", text: "say hi to Juno from me when you see her" },
      { by: "ada", text: "ha, will do", decoy: true },
    ],
  },
];
