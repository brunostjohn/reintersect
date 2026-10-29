import type { DecoySpec } from "#evals/stories/corpus/types";
import { agentChat, call, coding, conversation, decoyVoice, dm } from "#evals/stories/corpus/plan";

export const DECOY_SPECS: ReadonlyArray<DecoySpec> = [
  {
    id: "d01",
    role: "smallTalk",
    ...decoyVoice({
      cast: ["eng", "design", "ops", "sales"],
      title: "Friday lunch order",
      lines: [
        "Friday lunch order is open, ramen or the Lebanese place?",
        "ramen for me, extra egg",
        "Lebanese please, the halloumi wrap",
        "I'll collect orders until 11:30",
        "can someone grab napkins this time",
      ],
    }),
    plan: [
      conversation({ circle: "general", week: 0, size: "tiny" }),
      conversation({ circle: "general", week: 6, size: "large" }),
    ],
  },
  {
    id: "d02",
    role: "smallTalk",
    ...decoyVoice({
      cast: ["eng", "pm", "support", "marketing"],
      title: "Weekend plans",
      lines: [
        "any good weekend plans?",
        "hiking if the rain holds off",
        "my sister's wedding, wish me luck with the speech",
        "doing absolutely nothing and I can't wait",
      ],
    }),
    plan: [
      conversation({ circle: "general", week: 2, size: "small" }),
      conversation({ circle: "general", week: 8, size: "medium" }),
    ],
  },
  {
    id: "d03",
    role: "smallTalk",
    ...decoyVoice({
      cast: ["eng", "sales", "support"],
      title: "Football last night",
      lines: [
        "did anyone watch the match last night?",
        "that penalty in the 89th minute, unreal",
        "I fell asleep at half time, no regrets",
        "same time next week at the pub?",
      ],
    }),
    plan: [conversation({ circle: "general", week: 4, size: "medium" })],
  },
  {
    id: "d04",
    role: "smallTalk",
    ...decoyVoice({
      cast: ["design", "eng", "marketing"],
      title: "Office playlist",
      lines: [
        "who put jazz on the office speaker, I love it",
        "adding some 90s classics to the shared playlist",
        "please no more sea shanties",
      ],
    }),
    plan: [
      conversation({ circle: "general", week: 9, size: "small" }),
      conversation({ circle: "general", week: 11, size: "tiny" }),
    ],
  },
  {
    id: "d05",
    role: "smallTalk",
    ...decoyVoice({
      cast: ["eng", "ceo", "cto"],
      title: "Catching up",
      lines: [
        "how was your holiday, did you get any sun?",
        "loads, and I finally finished that book you lent me",
        "ok 👍",
        "thx",
      ],
    }),
    plan: [
      dm({ pair: "p1", week: 11, size: "small" }),
      dm({ pair: "p3", week: 5, size: "tiny" }),
      dm({ pair: "p3", week: 9, size: "small" }),
    ],
  },
  {
    id: "d06",
    role: "oneOff",
    ...decoyVoice({
      cast: ["sales", "eng", "ops"],
      title: "Berlin office wifi",
      lines: [
        "what's the wifi password at the Berlin office?",
        "it's on the card by the coffee machine, I'll DM you",
      ],
    }),
    plan: [conversation({ circle: "general", week: 1, size: "tiny" })],
  },
  {
    id: "d07",
    role: "oneOff",
    ...decoyVoice({
      cast: ["sales", "finance"],
      title: "Expense policy question",
      lines: [
        "can I expense a client dinner over 80 euros if I tell finance first?",
        "yes, just add the guest names to the receipt",
        "perfect, thanks",
      ],
    }),
    plan: [conversation({ circle: "gtm", week: 3, size: "small" })],
  },
  {
    id: "d08",
    role: "oneOff",
    ...decoyVoice({
      cast: ["eng", "ops"],
      title: "New laptop setup",
      lines: [
        "my new laptop won't join the VPN, anyone seen this?",
        "you need the new profile from the IT page",
        "installed it, still failing on the certificate step",
        "try removing the old certificate from the keychain first",
        "that worked, thank you!",
      ],
    }),
    plan: [conversation({ circle: "eng", week: 5, size: "medium" })],
  },
  {
    id: "d09",
    role: "oneOff",
    ...decoyVoice({
      cast: ["support", "eng"],
      title: "CSV export breaks on emoji",
      terms: ["CSV export", "emoji in names", "UTF-8 BOM"],
      lines: [
        "a customer's CSV export is garbled when names have emoji",
        "Excel needs a UTF-8 BOM, the export doesn't write one",
        "repro'd it locally with a name like 'Ana 🌻'",
        "fix is a one-liner, shipping it today",
        "customer confirmed the export opens fine now, closing this",
      ],
    }),
    plan: [conversation({ circle: "support", week: 6, size: "large" })],
  },
  {
    id: "d10",
    role: "oneOff",
    ...decoyVoice({
      cast: ["eng", "ops"],
      title: "Convert a CSV to JSON",
      lines: [
        "convert this CSV of office addresses to JSON with city and postcode fields",
        "Here is the JSON with city and postcode split out for all nine offices.",
      ],
    }),
    plan: [agentChat({ week: 2, shares: [] })],
  },
  {
    id: "d11",
    role: "oneOff",
    ...decoyVoice({
      cast: ["ops", "people"],
      title: "Lunch spots near the office",
      lines: [
        "what are good lunch spots within ten minutes of the office for a team of eight?",
        "Three places take groups of eight without a booking: the noodle bar, the taqueria and the deli.",
      ],
    }),
    plan: [agentChat({ week: 8, shares: ["general"] })],
  },
  {
    id: "d12",
    role: "oneOff",
    ...decoyVoice({
      cast: ["eng"],
      title: "Flaky date test",
      lines: [
        "the date formatting test fails every Sunday, find out why",
        "pin the timezone in the test setup",
      ],
    }),
    plan: [coding(4, "eng")],
  },
  {
    id: "d13",
    role: "oneOff",
    ...decoyVoice({
      cast: ["ops", "people", "eng"],
      title: "Quick sync",
      lines: ["quick sync about desks"],
    }),
    plan: [call({ place: "general", week: 1, summarized: false })],
  },
  {
    id: "d14",
    role: "oneOff",
    ...decoyVoice({
      cast: ["people", "ops"],
      title: "Leave request",
      lines: [
        "could you approve my leave request for the 14th and 15th when you get a sec?",
        "approved, enjoy the long weekend and say hi to your parents for me",
        "thank you, I'll make sure the rota is covered before I go",
      ],
    }),
    plan: [dm({ pair: "p6", week: 2, size: "small" })],
  },
  {
    id: "d21",
    role: "oneOff",
    ...decoyVoice({
      cast: ["cto", "salesLead"],
      title: "Talk proposal review",
      lines: [
        "can you review my conference talk proposal before Friday? it's about our sales process",
        "sure, send it over and I'll leave comments tonight after dinner",
        "sent, the abstract is the part I'm least sure about",
      ],
    }),
    plan: [dm({ pair: "p2", week: 2, size: "small" })],
  },
  {
    id: "d15",
    role: "nearMiss",
    ...decoyVoice({
      cast: ["design", "eng", "sales"],
      title: "Phone notifications",
      terms: ["push notifications", "iOS update"],
      entityKeys: ["product:ios app"],
      lines: [
        "since the iOS update my phone sends push notifications from the gym app at 6am",
        "settings, notifications, scroll forever, turn them off one by one",
        "honestly I just put mine on do not disturb all day",
      ],
    }),
    plan: [conversation({ circle: "general", week: 3, size: "small" })],
  },
  {
    id: "d16",
    role: "nearMiss",
    ...decoyVoice({
      cast: ["sales", "marketing", "design", "eng"],
      title: "Coffee place pricing",
      terms: ["pricing", "the loyalty card"],
      lines: [
        "the pricing at the new coffee place downstairs is wild, 6 euros for a flat white",
        "their loyalty card gets you every fifth one free though",
        "still cheaper than the one by the station",
        "I'm sticking with the office machine",
      ],
    }),
    plan: [conversation({ circle: "general", week: 5, size: "medium" })],
  },
  {
    id: "d17",
    role: "nearMiss",
    ...decoyVoice({
      cast: ["eng", "support"],
      title: "Flat search",
      terms: ["search", "listings"],
      lines: [
        "the search for a flat in Lisbon is brutal, every listing is gone in a day",
        "set up alerts on two sites, that's how I found mine",
      ],
    }),
    plan: [conversation({ circle: "general", week: 6, size: "small" })],
  },
  {
    id: "d18",
    role: "nearMiss",
    ...decoyVoice({
      cast: ["design", "pm"],
      title: "Puppy onboarding",
      terms: ["onboarding"],
      lines: ["onboarding my new puppy is harder than onboarding any new hire 🐶"],
    }),
    plan: [conversation({ circle: "general", week: 8, size: "tiny" })],
  },
  {
    id: "d19",
    role: "nearMiss",
    ...decoyVoice({
      cast: ["ops", "support", "eng"],
      title: "Snack cupboard audit",
      terms: ["audit"],
      lines: [
        "did a full audit of the snack cupboard, we have 40 bags of crisps and zero fruit",
        "I demand an evidence folder for the missing chocolate",
      ],
    }),
    plan: [conversation({ circle: "general", week: 10, size: "small" })],
  },
  {
    id: "d20",
    role: "nearMiss",
    ...decoyVoice({
      cast: ["support", "ops"],
      title: "Printer incident",
      terms: ["incident", "the printer"],
      lines: [
        "incident on the second floor: the printer is jammed and smoking slightly",
        "unplugged it, facilities are on their way",
        "it was a stapler inside the paper tray",
        "the vendor will replace the roller on Monday",
      ],
    }),
    plan: [
      conversation({ circle: "support", week: 9, size: "medium" }),
      call({ place: "support", week: 10 }),
    ],
  },
];
