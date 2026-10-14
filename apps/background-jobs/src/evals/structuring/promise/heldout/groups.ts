import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_GROUPS: ReadonlyArray<PromiseCase> = [
  {
    id: "weekend-rota",
    source: "call",
    category: "callNoise",
    day: H.mon,
    time: "10:00",
    lines: [
      { by: "tariq", text: "so the, uh, the rota for the weekend" },
      {
        by: "uma",
        text: "yeah, um, I'll, I'll get that out to everyone after we hang up",
        promise: {
          to: [],
          maybeTo: ["tariq"],
          text: "Send out the weekend rota",
          softDue: H.mon,
        },
      },
    ],
  },
  {
    id: "supplier-list",
    source: "call",
    category: "callNoise",
    day: H.tue,
    time: "15:00",
    lines: [
      { by: "wren", text: "we still need the supplier list" },
      {
        by: "zeno",
        text: "I'll email you the",
        promise: { to: ["wren"], text: "Email Wren the full supplier list", due: H.wed },
      },
      { by: "zeno", text: "full supplier list first thing tomorrow" },
    ],
  },
  {
    id: "floor-plan-window",
    source: "call",
    category: "callNoise",
    day: H.wed,
    time: "11:00",
    lines: [
      { by: "anouk", text: "can you see the floor plan" },
      { by: "brigid", text: "no, nothing yet" },
      { by: "anouk", text: "hold on, let me share the right window", decoy: true },
    ],
  },
  {
    id: "venue-numbers",
    source: "call",
    category: "callNoise",
    day: H.thu,
    time: "09:30",
    lines: [
      { by: "cosimo", text: "someone needs to ring the venue" },
      { by: "delphine", text: "I'll ring..." },
      { by: "cosimo", text: "sorry, you go" },
      {
        by: "delphine",
        text: "I'll ring the venue this afternoon and confirm the numbers",
        promise: {
          to: ["cosimo"],
          text: "Ring the venue and confirm the numbers",
          due: H.thu,
          alsoOn: [1],
        },
      },
    ],
  },
  {
    id: "storage-unit",
    source: "call",
    category: "callNoise",
    day: H.fri,
    time: "14:30",
    lines: [
      { by: "emrys", text: "the storage unit is a mess" },
      {
        by: "farid",
        text: "yeah, I'll, well, we should maybe have a clear-out sometime",
        decoy: true,
      },
    ],
  },
  {
    id: "ticket-sales-on-mute",
    source: "call",
    category: "callNoise",
    day: H.mon,
    time: "16:00",
    lines: [
      { by: "greer", text: "Hallie, can you hear us" },
      { by: "hallie", text: "sorry, I'll start again, I was on mute", decoy: true },
      { by: "hallie", text: "the tickets went on sale this morning" },
    ],
  },
  {
    id: "doors-and-band",
    source: "call",
    category: "callNoise",
    day: H.tue,
    time: "10:30",
    lines: [
      { by: "ivo", text: "so we open the doors at six" },
      { by: "kenji", text: "mm-hm" },
      { by: "ivo", text: "and the band is on at half seven" },
    ],
  },
  {
    id: "car-park-grit",
    source: "circleChat",
    category: "groupCounterpart",
    day: H.wed,
    time: "09:15",
    lines: [
      { by: "lorcan", text: "morning everyone, frost on the car park again" },
      {
        by: "marisol",
        text: "I'll grit the car park before nine tomorrow",
        promise: {
          to: [],
          maybeTo: ["lorcan"],
          text: "Grit the car park",
          due: H.thu,
          time: "09:00",
        },
      },
    ],
  },
  {
    id: "vegetarian-order",
    source: "circleChat",
    category: "groupCounterpart",
    day: H.thu,
    time: "11:40",
    lines: [
      {
        by: "niamh",
        text: "@Pilar can you send me the vegetarian order?",
        mentions: ["pilar"],
      },
      { by: "oskar", text: "has anyone seen the blue clipboard?" },
      {
        by: "pilar",
        text: "I'll send it before lunch",
        promise: {
          to: ["niamh"],
          text: "Send Niamh the vegetarian order",
          due: H.thu,
          time: "13:00",
        },
      },
    ],
  },
  {
    id: "stage-plan",
    source: "circleChat",
    category: "groupCounterpart",
    day: H.fri,
    time: "10:00",
    lines: [
      { by: "saoirse", text: "I need the stage plan for the lighting rig" },
      { by: "tariq", text: "and I need it for the sound check" },
      {
        by: "uma",
        text: "I'll pin the stage plan in here by noon",
        promise: {
          to: ["saoirse", "tariq"],
          text: "Pin the stage plan in the circle",
          due: H.fri,
          time: "12:00",
        },
      },
    ],
  },
  {
    id: "new-lanyard",
    source: "call",
    category: "groupCounterpart",
    day: H.mon,
    time: "14:00",
    lines: [
      { by: "wren", text: "Zeno, have you got a lanyard yet" },
      { by: "zeno", text: "no, not yet" },
      {
        by: "anouk",
        text: "I'll make you one today, Zeno",
        promise: { to: ["zeno"], text: "Make Zeno a lanyard", due: H.mon },
      },
    ],
  },
  {
    id: "stock-room-key",
    source: "circleChat",
    category: "groupCounterpart",
    day: H.tue,
    time: "16:05",
    lines: [
      {
        by: "brigid",
        text: "@Cosimo is the stock room unlocked?",
        mentions: ["cosimo"],
      },
      {
        by: "cosimo",
        text: "not yet. I'll unlock it once @Delphine brings the key back",
        mentions: ["delphine"],
        promise: { to: ["brigid"], text: "Unlock the stock room" },
      },
    ],
  },
];
