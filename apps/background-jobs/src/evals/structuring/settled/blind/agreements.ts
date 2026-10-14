import type { BlindCase } from "#evals/structuring/settled/blind/types";

export const BLIND_AGREEMENTS: ReadonlyArray<BlindCase> = [
  {
    id: "offsite-november",
    kind: "strongAgreement",
    title: "November offsite",
    evidence: [0, 1, 2],
    lines: [
      {
        by: "nico",
        text: "offsite: i vote lisbon, 2nd week of november. flights are cheap and the coworking place near cais do sodré can fit all of us",
      },
      { by: "bea", text: "lisbon yes!! i'm in" },
      { by: "arjun", text: "same, 2nd week works. book it" },
    ],
  },
  {
    id: "reminder-sms-day-before",
    kind: "strongAgreement",
    title: "Reminder SMS timing",
    evidence: [0, 1, 2],
    lines: [
      {
        by: "ines",
        text: "proposal for the no show problem: send the reminder sms 24h before instead of 2h. most cancellations happen the evening before and 2h is too late to refill the slot",
      },
      { by: "clem", text: "agree, 24h makes way more sense. i can change the job today" },
      { by: "marcus", text: "do it" },
    ],
  },
  {
    id: "steam-demo-date",
    kind: "strongAgreement",
    title: "Steam demo date",
    evidence: [0, 1, 2, 3],
    lines: [
      {
        by: "gwen",
        text: "can we lock the steam demo for oct 28? thats when next fest starts and the trailer will be done by then",
      },
      { by: "femi", text: "yes lets lock it" },
      { by: "lotte", text: "28th 🔒" },
      { by: "rafa", text: "locked. ill update the store page tonight" },
    ],
  },
  {
    id: "river-trust-interview-owner",
    kind: "strongAgreement",
    title: "River trust interview",
    evidence: [0, 1, 2],
    lines: [
      {
        by: "elodie",
        text: "who's doing the interview with the river trust people? i think wes should take it, he wrote the original piece",
      },
      { by: "wes", text: "happy to" },
      { by: "sana", text: "yes wes is the obvious pick" },
    ],
  },
  {
    id: "takehome-trim",
    kind: "strongAgreement",
    title: "Shorter take-home",
    evidence: [0, 1, 2],
    lines: [
      {
        by: "delphine",
        text: "the take-home is way too long, 3 candidates dropped out this month. what if we cut it to just the api part and do the frontend bit live in the interview",
      },
      { by: "priya", text: "100% agree, nobody should lose a weekend to our take-home" },
      { by: "tomasz", text: "+1 cut it" },
    ],
  },
  {
    id: "glaze-supplier-switch",
    kind: "strongAgreement",
    title: "Glaze supplier",
    evidence: [0, 1, 2],
    lines: [
      {
        by: "benji",
        text: "pottery crafts put prices up again. i say we move glaze orders to scarva from the next order, they're ~15% cheaper and deliver in 3 days",
      },
      { by: "hana", text: "yes please, i've been dying to try their tenmoku anyway" },
      { by: "rosa", text: "agreed, switch from the next order" },
    ],
  },
  {
    id: "paper-intake-buried",
    kind: "buriedAgreement",
    title: "Drop the paper intake form",
    evidence: [0, 1],
    lines: [
      {
        by: "yusuf",
        text: "let's drop the paper intake form and send the online one with the booking confirmation. reception retypes every paper form anyway",
      },
      {
        by: "clem",
        text: "omg the reception printer is out of toner AGAIN btw. anyway yes to killing the paper form, front desk will be thrilled. i'll tell them monday",
      },
    ],
  },
  {
    id: "send-day-tuesday",
    kind: "buriedAgreement",
    title: "Newsletter send day",
    evidence: [0, 1],
    lines: [
      {
        by: "wes",
        text: "open rates on tuesdays are 9 points above thursdays for the last 6 issues. we should move the send to tuesday 7am",
      },
      {
        by: "elodie",
        text: "random but did anyone else get a weird bounce alert from mailgun last night? looked like a one off. re tuesday: honestly makes sense and it gives me the weekend to edit. go for it",
      },
      { by: "sana", text: "lol the bounce was me testing, sorry" },
    ],
  },
  {
    id: "jam-theme",
    kind: "buriedAgreement",
    title: "Studio jam theme",
    evidence: [0, 1],
    lines: [
      {
        by: "femi",
        text: "theme for the studio jam this weekend, my pick is 'only one button'. keeps scope tiny which we need after last time",
      },
      {
        by: "gwen",
        text: "ok i was gonna argue for 'tides' bc it'd look pretty but one button is the smarter call for a 48h jam, lets go with it. also can someone bring the good extension cable",
      },
      { by: "rafa", text: "i'll bring the cable" },
    ],
  },
  {
    id: "retainer-flat-rate",
    kind: "buriedAgreement",
    title: "Bakery chain retainer",
    hard: true,
    evidence: [0, 1, 2],
    lines: [
      {
        by: "arjun",
        text: "for the bakery chain retainer i'd do 40h a month flat instead of hourly. they hate surprises on invoices",
      },
      {
        by: "bea",
        text: "they reaaally do, their cfo called me twice about the july invoice 😅 flat 40h is good with me. maybe we add something about rollover hours so it doesnt bite us",
      },
      { by: "arjun", text: "good shout, i'll put rollover capped at 10h in the draft" },
    ],
  },
  {
    id: "pickup-cutoff",
    kind: "counterAgreed",
    title: "Courier pickup and same-day cutoff",
    evidence: [1, 2, 3],
    lines: [
      { by: "oskar", text: "let's move the dpd pickup to 16:00 so we catch the late orders" },
      {
        by: "priya",
        text: "dpd won't come after 15:30 on our contract. what about 15:30 and we stop promising same day after 14:00 on the site?",
      },
      { by: "oskar", text: "ok that works, 15:30 + 14:00 cutoff" },
      { by: "delphine", text: "i'll change the cutoff text on checkout" },
    ],
  },
  {
    id: "kiln-firing-slot",
    kind: "counterAgreed",
    title: "Big kiln firing slot",
    evidence: [1, 2, 3],
    lines: [
      {
        by: "rosa",
        text: "can we fire the big kiln sunday nights from now on? electricity is cheapest then",
      },
      {
        by: "hana",
        text: "sunday night means nobody's here if it trips. monday 5am start instead? i'm in at 7 anyway",
      },
      { by: "rosa", text: "ah true. monday 5am it is" },
      { by: "benji", text: "👍" },
    ],
  },
  {
    id: "sprint-length",
    kind: "counterAgreed",
    title: "Sprint length",
    hard: true,
    evidence: [1, 2, 3],
    lines: [
      { by: "clem", text: "i think we should go to 1 week sprints, 2 weeks keeps slipping" },
      {
        by: "marcus",
        text: "1 week is a lot of planning overhead for 4 people. keep 2 weeks but add a demo on the middle wednesday?",
      },
      { by: "clem", text: "hmm ok yeah, a mid sprint demo i can live with" },
      { by: "ines", text: "works for me" },
    ],
  },
  {
    id: "trailer-music",
    kind: "counterAgreed",
    title: "Trailer music",
    evidence: [1, 2, 3],
    lines: [
      { by: "lotte", text: "for the trailer music lets license that track from artlist, €200" },
      {
        by: "rafa",
        text: "or we ask maya from the discord? she offered to score it for credit + €100",
      },
      { by: "lotte", text: "oh i forgot she offered. yes lets ask maya, way better story too" },
      { by: "gwen", text: "yes!! she's great" },
    ],
  },
];
