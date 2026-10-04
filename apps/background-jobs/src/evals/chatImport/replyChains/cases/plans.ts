import { casesFor, channel } from "#evals/chatImport/replyChains/cases/build";

const plan = casesFor("planning", channel("events", "Community"));

const decide = casesFor("decision", channel("dev", "Engineering"));

export const PLAN_CASES = [
  plan("plan-01", true, [
    [0, "Should we move the community game night to Saturdays?"],
    [1, "Saturday works better for the EU folks, Friday is late for them"],
    [2, "I can host Saturday at 19:00 UTC"],
    [0, "Let's try it for the next two weeks and see turnout"],
  ]),
  plan("plan-02", true, [
    [0, "Release 3.2 is planned for Thursday. Anything blocking?"],
    [1, "The migration script still needs a review"],
    [2, "I'll review it this afternoon"],
    [0, "Great, then Thursday stays unless the review finds something"],
  ]),
  plan("plan-03", true, [
    [0, "Who can help run the booth at the meetup on the 14th?"],
    [1, "I can do the morning shift"],
    [2, "I'll take the afternoon"],
    [0, "Thanks both, I'll bring the banner and stickers"],
  ]),
  plan("plan-04", true, [
    [0, "For the hackathon, do we want themes or open topic?"],
    [1, "Open topic gets more people, themes give better projects"],
    [2, "Could do open topic with optional theme prizes"],
    [0, "I like that, let's announce it that way"],
  ]),
  plan("plan-05", true, [
    [0, "We need to book the venue for the summer party by Friday"],
    [1, "The rooftop place quoted 1200 for 40 people"],
    [0, "Within budget. Can you confirm the date with them?"],
    [1, "Confirmed for July 18"],
  ]),
  plan("plan-06", true, [
    [0, "Proposal: code freeze Wednesday, release Friday, retro Monday"],
    [1, "Wednesday freeze is tight with the payments work"],
    [0, "Thursday freeze then, Friday release still ok?"],
    [1, "Yes that works"],
  ]),
  plan("plan-07", true, [
    [0, "Tournament bracket: single or double elimination?"],
    [1, "Double, single elim means half the teams play one match"],
    [2, "Double takes twice as long though, we only have 4 hours"],
    [1, "Then double elim with best of one until the finals"],
    [0, "Done, I'll set up the bracket"],
  ]),
  plan("plan-08", true, [
    [0, "When should we schedule the onboarding session for the new mods?"],
    [1, "Tuesday evening, most of them are in the Americas"],
    [0, "Tuesday 01:00 UTC then, I'll send invites"],
  ]),
  plan("plan-09", true, [
    [0, "The newsletter goes out next week, what should go in it?"],
    [1, "The new plugin API and the community showcase"],
    [2, "And a reminder about the survey, it closes on the 30th"],
    [0, "Got it, drafting now"],
  ]),
  plan("plan-10", true, [
    [0, "Thinking of a beta test weekend for the new map, thoughts?"],
    [1, "Yes, but cap it at 50 players so we can watch the servers"],
    [2, "I can collect feedback in a form afterwards"],
    [0, "Perfect, beta on the 21st with 50 slots"],
  ]),
  plan("plan-11", true, [
    [0, "Do we want a stream for the launch or just a blog post?"],
    [1, "Short stream with a demo, then the post"],
    [0, "Who can demo?"],
    [2, "I can, I built most of the editor"],
  ]),
  plan("plan-12", true, [
    [0, "Maintenance window for the database upgrade: Sunday 02:00 to 04:00 UTC?"],
    [1, "That's the lowest traffic time, fine by me"],
    [2, "I'll post the status page notice on Friday"],
  ]),
  decide("dec-01", true, [
    [0, "I want to switch our ORM to Drizzle, Prisma's cold starts are hurting us"],
    [1, "Migration cost is big, we have 80 models"],
    [0, "We could move new services first and leave the old ones"],
    [2, "Two ORMs forever is worse than slow cold starts in my opinion"],
    [0, "Fair. Let's measure the cold start cost properly before deciding"],
  ]),
  decide("dec-02", true, [
    [0, "Proposal: require two approvals on every PR"],
    [1, "That will slow down small fixes a lot"],
    [0, "Two for anything touching billing, one for the rest?"],
    [1, "That I can support"],
    [2, "Agreed, let's write it into the contributing guide"],
  ]),
  decide("dec-03", true, [
    [0, "Should the free tier keep unlimited projects?"],
    [1, "Unlimited is our main growth driver, I'd keep it"],
    [2, "Storage costs are up 40% though"],
    [1, "Then cap storage instead of projects"],
    [0, "Decision: unlimited projects, 1 GB storage cap on free"],
  ]),
  decide("dec-04", true, [
    [0, "Let's drop support for the old desktop app at the end of the quarter"],
    [1, "About 8% of users still use it daily"],
    [0, "We can show an in-app notice for two months first"],
    [1, "With a notice, ok"],
  ]),
  decide("dec-05", true, [
    [0, "I think we should ban links from new accounts in the first 24 hours"],
    [1, "It will annoy genuine new members sharing their projects"],
    [2, "We could allow links in #showcase only"],
    [0, "Good compromise, going with that"],
  ]),
  decide("dec-06", true, [
    [0, "Monorepo or separate repos for the SDKs?"],
    [1, "Monorepo, the SDKs share all the types"],
    [2, "Separate repos make releases independent though"],
    [1, "Changesets handles independent releases inside a monorepo"],
    [0, "Monorepo it is"],
  ]),
  decide("dec-07", true, [
    [0, "Should we rename the project before 1.0?"],
    [1, "The current name clashes with a big npm package, so yes"],
    [2, "Renaming breaks every tutorial out there"],
    [1, "Better now than after 1.0 when there are more"],
    [0, "Let's shortlist three names and vote on Friday"],
  ]),
  decide("dec-08", true, [
    [0, "Proposal: move standups to async written updates"],
    [1, "I'd miss the face time"],
    [0, "Keep one live sync on Mondays?"],
    [1, "Yes, that works for me"],
  ]),
  decide("dec-09", true, [
    [0, "Do we accept the sponsorship offer from the hosting company?"],
    [1, "Only if there is no requirement to switch our infra"],
    [0, "Their terms say logo placement only"],
    [2, "Then I'm in favour"],
  ]),
  decide("dec-10", true, [
    [0, "Ranked season should be 8 weeks instead of 12"],
    [1, "Shorter seasons mean more grinding stress"],
    [2, "Longer seasons lose players after week 6, the stats are clear"],
    [1, "Ok, 8 weeks but with a softer rank decay"],
  ]),
  decide("dec-11", true, [
    [0, "Can we standardise on pnpm across all repos?"],
    [1, "Two repos still need npm for a deploy tool"],
    [0, "That tool supports pnpm since last month"],
    [1, "Then no objection"],
  ]),
];
