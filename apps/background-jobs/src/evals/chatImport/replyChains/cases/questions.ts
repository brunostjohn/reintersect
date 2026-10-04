import { casesFor, channel } from "#evals/chatImport/replyChains/cases/build";

const qa = casesFor("questionAnswer", channel("help", "Support"));

const bug = casesFor("troubleshooting", channel("bugs", "Engineering"));

export const QUESTION_CASES = [
  qa("qa-01", true, [
    [0, "Does the staging database get reset every Monday?"],
    [1, "Yes, every Monday at 06:00 UTC from the nightly snapshot"],
    [0, "That explains my missing test data, thanks"],
  ]),
  qa("qa-02", true, [
    [0, "Where do I find the brand colours for the new site?"],
    [1, "In the design folder, file called brand-tokens. The primary is #4F46E5"],
    [2, "There is also a Figma library with the same tokens if you prefer that"],
    [0, "Perfect, found both"],
  ]),
  qa("qa-03", true, [
    [0, "How long do refunds usually take to show up for customers?"],
    [1, "Card refunds take 5 to 10 business days, PayPal is usually instant"],
    [0, "Good to know, I'll put that in the help article"],
  ]),
  qa("qa-04", true, [
    [0, "Is the office open on the bank holiday?"],
    [1, "Closed on Monday, open again Tuesday as normal"],
    [2, "Building security still runs, so badges work if you need to grab something"],
  ]),
  qa("qa-05", true, [
    [0, "What's the max upload size on the free plan?"],
    [1, "25 MB per file, 2 GB total"],
    [0, "And on Pro?"],
    [1, "250 MB per file and no total cap"],
  ]),
  qa("qa-06", true, [
    [0, "Anyone know which timezone the community calls use?"],
    [1, "They're listed in UTC on the events page"],
    [0, "Ah so 18:00 is 7pm for me in London, got it"],
  ]),
  qa("qa-07", true, [
    [0, "Can guests see the roadmap channel or only members?"],
    [1, "Members only. Guests get the public changelog instead"],
    [2, "If you need a guest to see it you can give them the Contributor role"],
    [0, "Makes sense, I'll ask them to apply for Contributor"],
  ]),
  qa("qa-08", true, [
    [0, "How do I export my notes to markdown?"],
    [1, "Settings, then Export, pick Markdown. It zips one file per note"],
    [0, "Worked, thank you"],
  ]),
  qa("qa-09", true, [
    [0, "Do we have a template for incident reports?"],
    [1, "Yes, it's pinned in #ops. Summary, timeline, impact, follow-ups"],
    [0, "Found it. Should I fill it in before or after the retro?"],
    [1, "Draft before, finalise after the retro"],
  ]),
  qa("qa-10", true, [
    [0, "What is the minimum Node version the CLI supports?"],
    [1, "Node 20. We dropped 18 in the 3.0 release"],
    [2, "The release notes mention it under breaking changes"],
  ]),
  qa("qa-11", true, [
    [0, "Is there a student discount for the course?"],
    [1, "40% off with a valid student email, apply through the support form"],
    [0, "Nice, applying now"],
  ]),
  qa("qa-12", true, [
    [0, "When does registration for the spring tournament close?"],
    [1, "Friday at midnight UTC"],
    [2, "Teams need at least 4 players registered by then"],
    [0, "We have 3, better find a fourth"],
  ]),
  bug("bug-01", true, [
    [0, "Login keeps looping back to the sign-in page on Safari"],
    [1, "Do you have cross-site tracking prevention on?"],
    [0, "Yes"],
    [
      1,
      "That blocks our auth cookie. We're moving auth to the same domain next week, for now turn it off for our site",
    ],
    [0, "Turned it off and it works now"],
  ]),
  bug("bug-02", true, [
    [0, "The export button does nothing on reports with more than 10k rows"],
    [1, "Can you check the browser console for an error?"],
    [0, "It says request entity too large"],
    [
      2,
      "That's the 10 MB API limit. Use the scheduled export for big reports, it streams to email",
    ],
  ]),
  bug("bug-03", true, [
    [0, "Bot stopped responding to commands about an hour ago"],
    [1, "The host had a restart, I'm bringing it back up"],
    [1, "Back online now, looks like it ran out of memory"],
    [0, "Confirmed it's answering again"],
  ]),
  bug("bug-04", true, [
    [0, "The mod pack crashes on launch after the latest update"],
    [1, "Which Java version?"],
    [0, "Java 17"],
    [1, "The new version needs Java 21, update and it should launch"],
    [0, "That fixed it"],
  ]),
  bug("bug-05", true, [
    [0, "Push notifications arrive twice on Android"],
    [1, "Are you logged in on two devices with the same account?"],
    [0, "Only one phone, but I reinstalled the app yesterday"],
    [1, "The old install token is still registered. Logging out and back in clears it"],
  ]),
  bug("bug-06", true, [
    [0, "CI fails on main with a lockfile mismatch"],
    [1, "Someone merged a dependency bump without updating the lockfile"],
    [2, "I'll push the lockfile fix now"],
    [2, "Pushed, main is green again"],
  ]),
  bug("bug-07", true, [
    [0, "Voice chat audio cuts out every few seconds for me"],
    [1, "Try switching the server region to Frankfurt in voice settings"],
    [0, "Still cutting out"],
    [2, "Is noise suppression on? It can drop audio on older CPUs"],
    [0, "Turned it off, much better now"],
  ]),
  bug("bug-08", true, [
    [0, "Dark mode makes the charts unreadable, the labels are black on dark grey"],
    [1, "Known issue, fix is in review and should ship Thursday"],
    [0, "Thanks for the heads up"],
  ]),
  bug("bug-09", true, [
    [0, "Getting a 429 from the API after about 50 requests"],
    [1, "Free keys are limited to 60 requests per minute"],
    [0, "Is there a way to raise it?"],
    [1, "Upgrade the key or batch requests, the batch endpoint takes up to 100 items"],
  ]),
  bug("bug-10", true, [
    [0, "Server map is showing an old version after the update"],
    [1, "Clear the map cache in launcher settings"],
    [0, "Done, still old"],
    [1, "Then the CDN hasn't refreshed yet, give it 30 minutes"],
    [0, "Updated now"],
  ]),
  bug("bug-11", true, [
    [0, "Calendar invites show the wrong time for people in Australia"],
    [1, "We were sending the time without a timezone. Fixed in 4.2.1"],
    [2, "Do old invites need to be resent?"],
    [1, "Yes, only the ones created before today"],
  ]),
  bug("bug-12", true, [
    [0, "Search returns nothing for words with accents like café"],
    [1, "Search index doesn't fold accents yet"],
    [2, "Workaround: searching cafe without the accent finds it"],
    [1, "Proper fix is on the board for next sprint"],
  ]),
];
