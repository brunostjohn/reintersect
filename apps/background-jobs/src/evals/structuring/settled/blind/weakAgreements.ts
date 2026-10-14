import type { BlindCase } from "#evals/structuring/settled/blind/types";

export const BLIND_WEAK_AGREEMENTS: ReadonlyArray<BlindCase> = [
  {
    id: "printer-swap-thumbs",
    kind: "weakAgreement",
    title: "Swap the bay 2 label printer",
    evidence: [2],
    lines: [
      { by: "priya", text: "zebra printer in bay 2 jammed again 🙃" },
      { by: "oskar", text: "3rd time this week lol" },
      {
        by: "priya",
        text: "ok proposal: we swap it with the spare from bay 4 tonight and send the broken one back under warrenty. bay 4 barely prints anything after 3",
        reactions: [{ emoji: "👍", by: ["oskar", "delphine"] }],
      },
      { by: "tomasz", text: "unrelated but who finished the oat milk" },
    ],
  },
  {
    id: "glaze-shoot-perfect",
    kind: "weakAgreement",
    title: "Celadon glaze product shoot",
    evidence: [0, 1],
    lines: [
      {
        by: "rosa",
        text: "can we do the shoot for the new celadon glazes thursday morning? light in the back room is best before 11",
      },
      { by: "benji", text: "perfect" },
    ],
  },
  {
    id: "standup-fine-by-me",
    kind: "weakAgreement",
    title: "Standup at 9:45",
    evidence: [0, 1, 3],
    lines: [
      {
        by: "marcus",
        text: "moving standup to 9:45 from next week so ines can do school drop off, that work for everyone?",
      },
      { by: "yusuf", text: "fine by me" },
      { by: "ines", text: "🙏 thank youu" },
      { by: "clem", text: "👍" },
    ],
  },
  {
    id: "sponsor-slot-kk",
    kind: "weakAgreement",
    title: "Hostlane sponsor slot placement",
    hard: true,
    evidence: [0, 1],
    lines: [
      {
        by: "sana",
        text: "for issue 14 i'd put the hostlane sponsor slot after the 2nd story instead of at the top. their clicks were way better mid issue last time",
      },
      { by: "wes", text: "kk" },
      { by: "sana", text: "cool, moving it in the template" },
    ],
  },
  {
    id: "playtest-branch-yep",
    kind: "weakAgreement",
    title: "Playtest build branch",
    evidence: [0, 3],
    lines: [
      {
        by: "lotte",
        text: "should we cut fridays playtest build from main instead of the feature branch? feature branch still has the broken save system",
      },
      { by: "gwen", text: "has anyone seen my charger" },
      { by: "femi", text: "blue one? its on the couch" },
      { by: "rafa", text: "yep main", replyTo: 0 },
      { by: "gwen", text: "ty!!" },
    ],
  },
  {
    id: "invoice-po-sgtm",
    kind: "weakAgreement",
    title: "PO numbers on invoices",
    evidence: [0, 1],
    lines: [
      {
        by: "bea",
        text: "clients keep asking for PO numbers on invoices. i'll add a PO field to the template, required for the 3 enterprise accounts and optional for everyone else",
      },
      { by: "arjun", text: "sgtm" },
    ],
  },
  {
    id: "import-window-ok-hand",
    kind: "weakAgreement",
    title: "Nightly import at 02:30",
    evidence: [0, 1],
    lines: [
      {
        by: "tomasz",
        text: "autovacuum is fighting the nightly import again. let's move the import to 02:30 so they stop overlapping",
      },
      { by: "oskar", text: "👌" },
      { by: "tomasz", text: "will change the cron after lunch" },
    ],
  },
  {
    id: "chipped-mug-refunds",
    kind: "weakAgreement",
    title: "Refunds for chipped mugs",
    evidence: [0, 1, 2],
    lines: [
      {
        by: "hana",
        text: "for the chipped mug complaints, lets just refund anything under €30 without asking for photos. chasing photos costs more than the mug",
      },
      { by: "rosa", text: "ok sure" },
      { by: "benji", text: "ya" },
    ],
  },
];
