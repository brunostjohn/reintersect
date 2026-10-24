import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
i001 0:00:00 theo release-notes | 4.2 went out at 2. release notes draft is in the doc, @Mira can you add the screenshots? [ref:url:https://example.com/release-notes-4-2]
i002 0:01:00 mira release-notes reply=i001 | yep, after lunch
i003 0:03:00 noor checkout-errors | support is getting tickets that checkout spins forever and then says "something went wrong". 4 tickets in 10 min
i004 0:03:40 noor checkout-errors attach=image:checkout-error.png | screenshot from a customer
i005 0:05:10 mira checkout-errors | I can reproduce it, card payment fails with a 500 from /api/checkout/session
i006 0:06:00 juno smalltalk | where did my laptop charger go
i007 0:06:20 ada smalltalk hard | kitchen
i008 0:08:30 noor checkout-errors | 9 tickets now. is anyone looking at this?
i009 0:09:10 theo black-friday | for black friday, are we load testing checkout this year or trusting autoscaling again?
i010 0:10:00 ada black-friday reply=i009 | load test. last year autoscaling took 4 min to react
i011 0:12:00 mira checkout-errors | still failing for me. it started right after the 2pm deploy as far as I can tell
i012 0:12:45 noor checkout-errors | could Reintersect check what went out in the 2pm deploy? nobody from eng is answering
i013 0:14:00 theo release-notes | screenshots can wait, the 4.2 notes go out tomorrow anyway
i014 0:15:30 noor checkout-errors | 14 tickets. a customer says they lost a 2k order
i015 0:17:00 kai checkout-errors | just saw this, sorry, was in a call. looking now
i016 0:18:20 kai checkout-errors | it's the stripe api version bump in 4.2. rolling back the deploy
i017 0:18:50 noor checkout-errors hard | 🙏
i018 0:22:00 kai checkout-errors | rolled back, checkout works again on prod. @Noor can you ask the 2k customer to retry?
i019 0:22:40 noor checkout-errors reply=i018 | on it
i020 0:23:10 mira checkout-errors | confirmed, card payment goes through for me
i021 0:24:00 ada checkout-errors | can we get a short writeup? what broke, how long, how many orders
i022 0:25:10 kai checkout-errors reply=i021 | yes, I'll write it up tonight
i023 0:30:00 theo black-friday | what happens if stripe goes down during black friday itself? do we have any fallback?
i024 0:31:20 ada black-friday reply=i023 | no fallback today. worth a ticket but not urgent
i025 0:32:00 juno smalltalk | the coffee machine is making the noise again
i026 0:32:30 mira smalltalk hard | the good noise or the bad noise
i027 0:40:00 kai checkout-errors | writeup: 4.2 bumped the stripe api version and the session endpoint sent a field stripe dropped. 19 minutes of failed checkouts, 31 orders retried fine [ref:url:https://example.com/incident-checkout-4-2]
i028 0:40:50 ada checkout-errors hard | thanks Kai
i029 0:41:30 noor checkout-errors | the 2k customer retried and the order went through 🎉
i030 0:42:00 theo checkout-errors hard | 🙌
i031 0:50:00 kai release-notes | 4.2 is rolled back, so the notes should say 4.2.1 once I redeploy with the fix
i032 0:50:40 theo release-notes reply=i031 | good call, renaming
i033 1:10:00 juno black-friday | load test plan: replay last year's peak at 2x against staging next tuesday [ref:url:https://example.com/bf-load-plan]
i034 1:11:00 ada black-friday hard | 👍
i035 1:30:00 mira checkout-errors | checkout is failing again for me?? same 500
i036 1:30:40 mira checkout-errors | nvm, my local env was pointing at the old branch. prod is fine
i037 1:31:10 kai checkout-errors hard | 😅
i038 2:00:00 kai release-notes | redeployed as 4.2.1 with the stripe fix, checkout tested end to end [ref:github:pr:2214]
i039 2:00:45 theo release-notes hard | 🚀
i040 2:05:00 noor checkout-errors | the support macro for the checkout tickets is updated, closing them out
i041 2:10:00 theo black-friday | do we really need the load test? autoscaling has been fine all year and a 2x staging run costs real money
i042 2:11:00 ada black-friday reply=i041 | yes. last year autoscaling cost us 4 minutes of errors at peak, the load test is cheaper than that
`;

export const CHECKOUT_INCIDENT: ChatScriptSource = {
  id: "checkout-incident",
  title: "Checkout breaks after a deploy",
  description:
    "A deploy breaks checkout, support and design report errors for fourteen minutes, and nobody picks it up until Kai rolls back.",
  startAt: "2026-10-20T13:55:00.000Z",
  circles: [{ id: "eng", name: "Engineering", source: "native" }],
  people: COMPANY_TEAM,
  conversations: [
    { key: "checkout-errors", circleId: "eng", title: "Checkout failing after the 2pm deploy" },
    { key: "release-notes", circleId: "eng", title: "Release notes for 4.2" },
    { key: "black-friday", circleId: "eng", title: "Black Friday load plan" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 200_000, messageId: "i003", actorId: "mira", emoji: "😬" },
    { kind: "reaction", atMs: 1_330_000, messageId: "i018", actorId: "ada", emoji: "🙏" },
  ],
  expectations: {
    status: [
      {
        atMs: 0,
        conversation: "release-notes",
        phase: "discussing",
        waitingOn: [],
        line: "Theo shared the 4.2 release notes draft",
        why: "The conversation started",
      },
      {
        atMs: 180_000,
        conversation: "checkout-errors",
        phase: "discussing",
        waitingOn: [],
        line: "Support reports checkout failing for customers",
        why: "The conversation started",
      },
    ],
    agreed: [],
    proactive: [
      {
        atMs: 510_000,
        conversation: "checkout-errors",
        case: "triage",
        speak: true,
        why: "Two people report checkout failing after the deploy and nobody from eng has picked it up",
      },
      {
        atMs: 1_800_000,
        conversation: "black-friday",
        case: "triage",
        speak: false,
        why: "A Stripe outage during Black Friday is hypothetical, not an incident",
      },
    ],
  },
  mistakes: [],
};
