import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
x001 0:00.0 ada q4-hiring | ok q4 hiring plan. i think we need two engineers and a product designer before january
x002 0:18.5 noor smalltalk | morning ☀️
x003 0:30.2 kai q4-hiring | two backend or one backend one mobile?
x004 0:52.0 ada q4-hiring reply=x003 | one of each. mobile is where we're thinnest
x005 1:10.7 mira office-move | movers quoted 3.2k for the move to the new office, they can do nov 14 or nov 21
x006 1:30.0 juno smalltalk | morning all
x007 1:45.3 theo q4-hiring | designer first imo, mira is doing three jobs
x008 2:02.8 mira q4-hiring hard | i'm fine 🙃
x009 2:10.0 theo q4-hiring hard | you are not
x010 2:35.6 noor office-lease | lease draft for the new place came back. landlord wants a 3 year term and 2 months deposit
x011 2:58.1 ada office-lease | 3 years is a lot for us. can we push for 2 with an option?
x012 3:20.0 noor office-lease reply=x011 | i'll ask, they seemed flexible on term, not on deposit
x013 3:44.9 juno office-move | do we need movers at all? it's 12 desks and a fridge
x014 4:02.0 mira office-move reply=x013 | the fridge alone justifies it
x015 4:15.5 kai smalltalk | the fridge has seen things
x016 4:22.0 juno smalltalk hard | lol
x017 4:50.3 theo soc2-vendor | we need to pick a SOC 2 vendor this month or the Ostrander deal slips. auditly or certwise?
x018 5:12.0 kai soc2-vendor | used certwise at my last place, evidence collection was fine, the policies were meh
x019 5:30.4 ada soc2-vendor | price?
x020 5:48.9 theo soc2-vendor reply=x019 | both around 9-11k first year, i've got calls with both
x021 6:10.0 noor q4-hiring | can we afford two of them though, with the new office?
x022 6:35.2 ada q4-hiring reply=x021 | yes if we raise in feb as planned. tight but yes
x023 6:52.0 noor q4-hiring hard | ok
x024 7:20.7 mira holiday-party | holiday party! dec 12 or dec 19?
x025 7:35.0 juno holiday-party | 12, half the team is gone by the 19th
x026 7:48.3 theo holiday-party hard | 12
x027 8:05.0 kai holiday-party hard | the 12th works for me
x028 8:30.6 noor holiday-party | the boathouse does groups of 20, i can book it
x029 8:44.0 ada holiday-party hard | yes boathouse
x030 9:10.2 kai smalltalk hard | lol every thread today is just dates
x031 30:02.0 theo soc2-vendor | call with auditly done. faster setup, they claim 3 weeks to audit-ready
x032 30:25.3 kai soc2-vendor | they all claim that lol
x033 30:40.0 theo soc2-vendor | certwise wants 3 weeks for the evidence import alone
x034 31:05.8 ada soc2-vendor | which one integrates with our github and google workspace without a pile of manual stuff
x035 31:30.0 kai soc2-vendor reply=x034 | both do github. auditly's google one is better
x036 32:10.4 noor office-lease | landlord says yes to 2 years with an option for a 3rd, deposit stays at 2 months
x037 32:30.0 ada office-lease reply=x036 | that's fine, let's take it
x038 32:42.1 theo office-lease hard | nice
x039 33:15.0 mira office-move | booking the movers for nov 21 then? gives us time after the lease is signed
x040 33:40.6 juno office-move hard | 21 👍
x041 34:05.2 noor recruiter-agency topic | speaking of hiring, the agency contract from Talentry came back. they want 22% of first year salary
x042 34:30.0 ada recruiter-agency | 22 is steep. the last agency did 18
x043 34:55.8 kai recruiter-agency | do we even need an agency for the designer? mira's network is good
x044 35:20.0 mira recruiter-agency | for design yes i can handle it. for mobile we need help
x045 35:44.4 noor recruiter-agency | ok i'll counter at 18 for engineering roles only
x046 36:00.0 ada recruiter-agency hard | 👍
x047 36:30.9 juno smalltalk | anyone else's laptop updating itself mid-call today
x048 36:40.0 theo smalltalk hard | every single day
x049 37:05.0 mira smalltalk attach=gif:computer-says-no.gif |
x050 38:20.4 theo soc2-vendor | leaning auditly. faster, better google integration, price is the same
x051 38:45.0 kai soc2-vendor hard | +1 auditly
x052 39:02.6 ada soc2-vendor | agreed, auditly. @Theo can you get the contract over this week
x053 39:30.0 theo soc2-vendor reply=x052 | yep, booking the kickoff too
x054 40:15.0 theo soc2-vendor | ok booked the kickoff with them for thursday
x055 1:20:00 mira office-move | movers booked for nov 21. also ordering 4 more desks for the new people
x056 1:20:30 noor office-lease | sending the signed lease over today, deposit goes out friday
x057 1:21:10 theo office-lease | wait, these two are the same thing. moving and the lease, merging them
x058 1:21:45 mira office-lease hard | fair lol
x059 1:22:30 juno office-lease | does the new place have a dishwasher. asking for the fridge
x060 1:22:50 noor office-lease reply=x059 | it does
x061 1:23:20 kai smalltalk | ok the fridge is getting its own conversation next
x062 1:23:30 juno smalltalk hard | it deserves one
x063 1:25:10 noor holiday-party | boathouse booked for dec 12, 7pm. deposit paid
x064 1:25:40 mira holiday-party hard | 🎉
x065 1:26:15 ada holiday-party | can we do a secret santa too? 20 euro cap
x066 1:26:40 theo holiday-party hard | yes
x067 1:26:52 juno holiday-party hard | yes!!
x068 1:27:30 noor holiday-party | i'll set up the draw on monday
x069 1:28:10 kai smalltalk | is it weird i'm already thinking about what to get
x070 1:28:20 mira smalltalk hard | yes
x071 2:30:05 noor recruiter-agency | Talentry came back at 19% for engineering roles, design excluded
x072 2:30:40 ada recruiter-agency | 19 is fine. sign it
x073 2:30:55 kai recruiter-agency hard | 👍
x074 2:31:30 noor recruiter-agency | signing. they want the mobile JD by next week
x075 2:32:10 kai recruiter-agency | i'll write the mobile JD, @Noor send me their template
x076 2:32:40 noor recruiter-agency reply=x075 | sent
x077 2:35:02 theo soc2-vendor | auditly contract signed [ref:url:https://example.com/contracts/auditly-2026], kickoff thursday at 2
x078 2:35:30 ada soc2-vendor hard | 🙌
x079 2:36:00 ada soc2-vendor | marking this as doing
x080 2:37:20 juno smalltalk | someone left a whole pizza in the kitchen, it's free real estate
x081 2:37:35 theo smalltalk hard | omw
x082 2:37:40 kai smalltalk hard | omw
x083 2:38:05 mira smalltalk attach=gif:running-cat.gif |
x084 2:40:30 mira office-lease | desk order placed, arrives nov 19, two days before the movers
x085 2:41:00 noor office-lease | lease signed by both sides 🎉 [ref:url:https://example.com/docs/lease-2026]
x086 2:41:20 ada office-lease hard | 🙌
x087 4:00:05 theo soc2-vendor | kickoff notes: 41 controls, we already pass 23. evidence import starts monday
x088 4:00:40 kai soc2-vendor | which controls are we failing
x089 4:01:30 theo soc2-vendor reply=x088 | mostly access reviews and the offboarding checklist. @Juno the offboarding one is yours
x090 4:02:10 juno soc2-vendor | on it, i'll write it up this week
x091 4:05:00 kai recruiter-agency | mobile JD draft [ref:url:https://example.com/docs/mobile-jd]
x092 4:05:40 noor recruiter-agency reply=x091 | looks good, sending to Talentry
x093 4:06:00 mira recruiter-agency | add that we're remote friendly in europe
x094 4:06:20 kai recruiter-agency hard | added
x095 4:10:15 juno smalltalk | random but has anyone tried the new ramen place by the station
x096 4:10:40 noor smalltalk | yes, get the spicy miso
x097 4:10:55 ada smalltalk hard | seconded
x098 4:15:30 noor holiday-party | secret santa draw is set up, everyone got an email
x099 4:15:50 theo holiday-party hard | got mine 👀
x100 4:16:10 kai holiday-party hard | oh no
x101 4:20:00 mira office-lease | movers want a floor plan for the new place, anyone have it?
x102 4:20:30 noor office-lease reply=x101 attach=file:new-office-floorplan.pdf | here
x103 4:21:00 mira office-lease hard | ty
x104 4:25:10 juno soc2-vendor | offboarding checklist draft is in notion, @Theo can you review
x105 4:26:00 theo soc2-vendor reply=x104 | reviewing now
x106 4:30:40 theo soc2-vendor | approved, uploaded as evidence in auditly. 24 of 41 now
x107 4:31:00 kai soc2-vendor hard | 🔥
x108 4:35:00 ada smalltalk | ok i'm logging off early, dentist 😬
x109 4:35:15 noor smalltalk hard | good luck
x110 4:40:20 mira holiday-party | does the boathouse do vegetarian? asking for half the team
x111 4:41:00 noor holiday-party reply=x110 | yes, set menu has a veggie option
x112 4:41:15 mira holiday-party hard | 🙏
`;

export const CORRECTION_STORM: ChatScriptSource = {
  id: "correction-storm",
  title: "Correction storm",
  description:
    "People move, unfile, merge, split, rename and re-status conversations while six topics run in one ops circle.",
  startAt: "2026-10-08T08:05:00.000Z",
  circles: [{ id: "ops", name: "Ops", source: "native" }],
  people: COMPANY_TEAM,
  conversations: [
    { key: "q4-hiring", circleId: "ops", title: "Q4 hiring plan: two engineers and a designer" },
    { key: "office-move", circleId: "ops", title: "Moving to the bigger office in November" },
    { key: "office-lease", circleId: "ops", title: "Signing the new office lease" },
    { key: "soc2-vendor", circleId: "ops", title: "Picking a SOC 2 compliance vendor" },
    { key: "holiday-party", circleId: "ops", title: "Holiday party date and venue" },
    { key: "recruiter-agency", circleId: "ops", title: "Talentry recruiting agency fee" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 160_000, messageId: "x010", actorId: "ada", emoji: "😬" },
    {
      kind: "correction",
      atMs: 600_000,
      actorId: "kai",
      correction: { action: "move", messageId: "x027", to: "holiday-party" },
    },
    {
      kind: "correction",
      atMs: 620_000,
      actorId: "mira",
      correction: { action: "unfile", messageId: "x030" },
    },
    {
      kind: "correction",
      atMs: 1_850_000,
      actorId: "noor",
      correction: { action: "move", messageId: "x021", to: "q4-hiring" },
    },
    {
      kind: "correction",
      atMs: 1_900_000,
      actorId: "theo",
      correction: { action: "move", messageId: "x033", to: "soc2-vendor" },
    },
    { kind: "reaction", atMs: 1_940_000, messageId: "x036", actorId: "mira", emoji: "🎉" },
    {
      kind: "correction",
      atMs: 2_170_000,
      actorId: "ada",
      correction: { action: "split", messageId: "x041", into: "recruiter-agency" },
    },
    {
      kind: "correction",
      atMs: 4_880_000,
      actorId: "theo",
      correction: { action: "merge", conversation: "office-move", into: "office-lease" },
    },
    { kind: "reaction", atMs: 5_115_000, messageId: "x063", actorId: "kai", emoji: "🎉" },
    {
      kind: "correction",
      atMs: 5_340_000,
      actorId: "noor",
      correction: {
        action: "rename",
        conversation: "holiday-party",
        title: "Holiday party on Dec 12 at the boathouse",
      },
    },
    {
      kind: "correction",
      atMs: 9_370_000,
      actorId: "ada",
      correction: { action: "status", conversation: "soc2-vendor", phase: "doing", waitingOn: [] },
    },
    { kind: "reaction", atMs: 9_665_000, messageId: "x085", actorId: "juno", emoji: "🎉" },
  ],
  expectations: {
    status: [
      {
        atMs: 524_000,
        conversation: "holiday-party",
        phase: "agreed",
        waitingOn: [],
        line: "Dec 12 at the boathouse, Noor is booking it",
        why: "Juno, Theo and Ada backed the 12th and the boathouse",
      },
      {
        atMs: 1_962_100,
        conversation: "office-lease",
        phase: "agreed",
        waitingOn: [],
        line: "2 year lease with an option for a third, 2 month deposit",
        why: "Ada accepted the landlord's new terms",
      },
      {
        atMs: 2_342_600,
        conversation: "soc2-vendor",
        phase: "agreed",
        waitingOn: [],
        line: "Going with Auditly, Theo is getting the contract this week",
        why: "Theo and Kai leaned Auditly and Ada agreed",
      },
      {
        atMs: 9_055_000,
        conversation: "recruiter-agency",
        phase: "agreed",
        waitingOn: [],
        line: "Talentry at 19% for engineering roles, design hires go through Mira",
        why: "Ada approved Noor's counter",
      },
      {
        atMs: 9_370_000,
        conversation: "soc2-vendor",
        phase: "doing",
        waitingOn: [],
        line: "Auditly contract signed, kickoff on Thursday",
        why: "Ada set it to Doing",
      },
    ],
    agreed: [
      {
        atMs: 524_000,
        conversation: "holiday-party",
        statement: "The holiday party is on Dec 12 at the boathouse",
        evidenceMessageIds: ["x024", "x025", "x026", "x028", "x029"],
      },
      {
        atMs: 1_962_100,
        conversation: "office-lease",
        statement:
          "Take the new office on a 2 year lease with an option for a third and 2 months deposit",
        evidenceMessageIds: ["x036", "x037", "x038"],
      },
      {
        atMs: 2_342_600,
        conversation: "soc2-vendor",
        statement: "Auditly is the SOC 2 vendor and Theo gets the contract signed this week",
        evidenceMessageIds: ["x050", "x051", "x052"],
      },
      {
        atMs: 9_055_000,
        conversation: "recruiter-agency",
        statement: "Sign Talentry at 19% for engineering roles, with design hires excluded",
        evidenceMessageIds: ["x071", "x072", "x073"],
      },
    ],
    proactive: [],
  },
  mistakes: [
    { messageId: "x021", assignedTo: "office-lease", fixedBy: "person" },
    { messageId: "x027", assignedTo: "office-move", fixedBy: "person" },
    { messageId: "x033", assignedTo: "q4-hiring", fixedBy: "person" },
    { messageId: "x054", assignedTo: "holiday-party", fixedBy: "recheck" },
  ],
};
