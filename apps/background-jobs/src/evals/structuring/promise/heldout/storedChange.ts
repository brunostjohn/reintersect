import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_STORED_CHANGE: ReadonlyArray<PromiseCase> = [
  {
    id: "seed-order",
    source: "dm",
    category: "storedChange",
    day: H.tue,
    time: "14:00",
    stored: [
      {
        by: "oskar",
        to: ["pilar"],
        text: "Place the spring seed order",
        due: H.wed,
        saidDay: H.mon,
        saidTime: "09:00",
        change: { kind: "redate", on: 1, due: H.fri },
      },
    ],
    lines: [
      { by: "pilar", text: "is the seed order going in tomorrow?" },
      { by: "oskar", text: "it's delayed, the catalogue is late. I'll place it Friday instead" },
    ],
  },
  {
    id: "choir-poster",
    source: "circleChat",
    category: "storedChange",
    day: H.wed,
    time: "10:00",
    stored: [
      {
        by: "greer",
        to: ["ivo"],
        text: "Design the choir concert poster",
        due: H.fri,
        saidDay: H.mon,
        saidTime: "15:00",
        change: { kind: "close", on: 1 },
      },
    ],
    lines: [
      { by: "ivo", text: "how's the poster looking?" },
      {
        by: "greer",
        text: "I'm sorry, I have to back out of the poster, my week has fallen apart",
      },
    ],
  },
  {
    id: "tour-schedule",
    source: "call",
    category: "storedChange",
    day: H.tue,
    time: "10:25",
    stored: [
      {
        by: "wren",
        to: ["anouk"],
        text: "Draft the full tour schedule",
        due: H.thu,
        saidDay: H.tue,
        saidTime: "10:03",
        change: { kind: "reword", on: 1 },
      },
    ],
    lines: [
      { by: "anouk", text: "do you need anything from me for the tour schedule" },
      { by: "wren", text: "change of plan on that, I'll draft the first week only, same deadline" },
    ],
  },
  {
    id: "spare-keys",
    source: "dm",
    category: "storedChange",
    day: H.thu,
    time: "09:30",
    stored: [
      {
        by: "lorcan",
        to: ["marisol"],
        text: "Cut a spare set of keys for Marisol",
        saidDay: H.wed,
        saidTime: "11:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      { by: "marisol", text: "no need for the spare keys any more, the caretaker gave me a set" },
      { by: "lorcan", text: "great, thanks for letting me know" },
    ],
  },
  {
    id: "minibus-seats",
    source: "circleChat",
    category: "storedChange",
    day: H.wed,
    time: "12:00",
    stored: [
      {
        by: "farid",
        to: ["greer"],
        text: "Reserve two minibus seats for Greer",
        due: H.fri,
        saidDay: H.tue,
        saidTime: "10:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "greer",
        text: "@Farid never mind about the minibus seats, I'm getting a lift",
        mentions: ["farid"],
      },
    ],
  },
  {
    id: "sound-check-slot",
    source: "call",
    category: "storedChange",
    day: H.thu,
    time: "14:20",
    present: ["kenji"],
    stored: [
      {
        by: "kenji",
        to: ["ivo"],
        text: "Book Ivo a sound check slot",
        saidDay: H.thu,
        saidTime: "14:03",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [{ by: "ivo", text: "forget it about the sound check slot, we're going acoustic" }],
  },
  {
    id: "committee-minutes",
    source: "dm",
    category: "storedChange",
    day: H.wed,
    time: "15:00",
    stored: [
      {
        by: "saoirse",
        to: ["tariq"],
        text: "Circulate the committee minutes",
        due: H.fri,
        saidDay: H.mon,
        saidTime: "13:00",
      },
    ],
    lines: [
      { by: "tariq", text: "any chance of the minutes tomorrow rather than Friday?" },
      { by: "saoirse", text: "afraid not, Friday is the best I can do", decoy: true },
    ],
  },
  {
    id: "raffle-prizes",
    source: "circleChat",
    category: "storedChange",
    day: H.wed,
    time: "12:00",
    stored: [
      {
        by: "uma",
        to: ["zeno"],
        text: "Collect the raffle prizes",
        due: H.thu,
        saidDay: H.tue,
        saidTime: "09:00",
      },
    ],
    lines: [
      { by: "zeno", text: "are the raffle prizes sorted for Thursday?" },
      {
        by: "uma",
        text: "probably. there's a chance it slips to Friday, I'll know more tonight",
        decoy: true,
      },
    ],
  },
  {
    id: "coach-booking",
    source: "dm",
    category: "storedChange",
    day: H.wed,
    time: "10:00",
    stored: [
      {
        by: "hallie",
        to: ["kenji"],
        text: "Send Kenji the volunteer rota",
        due: H.thu,
        saidDay: H.tue,
        saidTime: "14:00",
      },
    ],
    lines: [
      {
        by: "kenji",
        text: "never mind about the coach booking, the club is sorting it",
        decoy: true,
      },
      { by: "hallie", text: "ok, good to know", decoy: true },
    ],
  },
  {
    id: "amp-delivery",
    source: "call",
    category: "storedChange",
    day: H.wed,
    time: "16:25",
    stored: [
      {
        by: "cosimo",
        to: ["delphine"],
        text: "Send Delphine the lighting plan",
        due: H.fri,
        saidDay: H.wed,
        saidTime: "16:04",
      },
    ],
    lines: [
      { by: "delphine", text: "is Emrys still bringing the amp on Thursday" },
      {
        by: "cosimo",
        text: "no, Emrys can't do Thursday, he said Saturday instead",
        decoy: true,
      },
    ],
  },
  {
    id: "banner-artwork",
    source: "dm",
    category: "storedChange",
    day: H.tue,
    time: "15:00",
    present: ["wren"],
    stored: [
      {
        by: "wren",
        to: ["zeno"],
        text: "Send Zeno the banner artwork",
        due: H.wed,
        saidDay: H.mon,
        saidTime: "11:00",
      },
    ],
    lines: [{ by: "zeno", text: "no need to rush the banner artwork, Wednesday is fine" }],
  },
  {
    id: "allotment-fence",
    source: "circleChat",
    category: "storedChange",
    day: H.tue,
    time: "11:00",
    stored: [
      {
        by: "oskar",
        to: ["pilar"],
        text: "Mend the allotment fence",
        due: H.sat,
        saidDay: H.mon,
        saidTime: "10:00",
      },
    ],
    lines: [
      { by: "niamh", text: "honestly don't bother, the whole fence is coming down in spring" },
    ],
  },
  {
    id: "ticket-batch",
    source: "call",
    category: "storedChange",
    day: H.wed,
    time: "11:20",
    present: ["anouk", "cosimo"],
    stored: [
      {
        by: "anouk",
        to: ["brigid", "cosimo"],
        text: "Send Brigid and Cosimo the ticket batch",
        due: H.fri,
        saidDay: H.wed,
        saidTime: "11:03",
      },
    ],
    lines: [
      { by: "brigid", text: "no need to send them to me, I've already got mine", decoy: true },
    ],
  },
];
