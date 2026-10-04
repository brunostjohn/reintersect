import { casesFor, channel } from "#evals/chatImport/replyChains/cases/build";

const link = casesFor("linkDiscussion", channel("links", "General"));

const code = casesFor("codeHelp", channel("code-help", "Engineering"));

const mod = casesFor("moderation", channel("mod-chat", "Staff"));

export const SHARING_CASES = [
  link("link-01", true, [
    [0, "Good write-up on database connection pooling: https://example.com/pooling-guide"],
    [1, "The part about transaction mode explains our timeouts last week"],
    [0, "Exactly, we should switch the worker pool to session mode"],
  ]),
  link("link-02", true, [
    [0, "New accessibility guidelines are out https://example.org/wcag-update"],
    [1, "Focus indicators are now required to have 3:1 contrast"],
    [2, "Our buttons fail that in dark mode, I'll open an issue"],
  ]),
  link("link-03", true, [
    [0, "This talk on rate limiting is worth 20 minutes https://example.com/talk"],
    [1, "Watched it. The token bucket section is the clearest explanation I've seen"],
    [0, "We could use the same approach for the public API"],
  ]),
  link("link-04", true, [
    [0, "Patch notes for 1.4 https://example.com/patch-1-4"],
    [1, "They nerfed the healer cooldown by 5 seconds"],
    [2, "That changes the raid comp, we need a second healer for the last boss"],
    [1, "Or bring the shield class instead"],
  ]),
  link("link-05", true, [
    [0, "Interesting study on remote work productivity https://example.org/study"],
    [1, "Sample is only 200 people though"],
    [0, "True, but the finding about meeting-free days matches our survey"],
  ]),
  link("link-06", true, [
    [0, "Found a free icon set with a permissive licence https://example.com/icons"],
    [1, "MIT licensed, so we can ship it in the app"],
    [2, "Style matches ours too, I'll swap the settings icons"],
  ]),
  link("link-07", true, [
    [0, "Someone benchmarked the three state libraries https://example.com/bench"],
    [1, "Memory numbers look off, they measured in dev mode"],
    [0, "Good catch, the production numbers are in the appendix and much closer"],
  ]),
  link("link-08", true, [
    [0, "City council posted the new park opening hours https://example.gov/parks"],
    [1, "Gates close at 8 now, our Thursday run needs to start earlier"],
    [0, "Move it to 6:30 then"],
  ]),
  link("link-09", true, [
    [0, "Guide for setting up mod loaders on Linux https://example.com/linux-mods"],
    [1, "Step 3 is outdated, the installer moved to the releases page"],
    [0, "Thanks, I'll update the pinned version of the guide"],
  ]),
  link("link-10", true, [
    [0, "Postmortem from the cloud outage yesterday https://example.com/postmortem"],
    [1, "Root cause was a config push to all regions at once"],
    [2, "We do the same with feature flags, worth adding a staged rollout"],
  ]),
  link("link-11", true, [
    [0, "Recipe for the potluck: https://example.com/lentil-soup"],
    [1, "Is it nut free? Two people have allergies"],
    [0, "Yes, no nuts in it"],
  ]),
  code("code-01", true, [
    [0, "Why does `useEffect` run twice in dev?"],
    [1, "React strict mode mounts components twice to catch side effects"],
    [0, "So it won't happen in production?"],
    [1, "Right, only in development builds"],
  ]),
  code("code-02", true, [
    [0, "My SQL is slow: `SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at`"],
    [1, "Add an index on (customer_id, created_at)"],
    [0, "Went from 900ms to 4ms"],
  ]),
  code("code-03", true, [
    [0, "How do I make a Python list without duplicates but keep the order?"],
    [1, "`list(dict.fromkeys(items))`"],
    [2, "Works because dicts keep insertion order since 3.7"],
  ]),
  code("code-04", true, [
    [0, "Getting `TypeError: cannot read properties of undefined (reading 'map')`"],
    [1, "Your data isn't loaded yet on the first render. Default it to an empty array"],
    [0, "`const items = data?.items ?? []` fixed it"],
  ]),
  code("code-05", true, [
    [0, "Is there a way to make git ignore file mode changes?"],
    [1, "`git config core.fileMode false`"],
    [0, "Thanks, that cleaned up the diff"],
  ]),
  code("code-06", true, [
    [0, "Rust borrow checker complains when I push to a vec while iterating it"],
    [1, "Collect the new items into a second vec and extend after the loop"],
    [2, "Or iterate by index if you need to read and push"],
    [0, "Second vec worked, cleaner too"],
  ]),
  code("code-07", true, [
    [0, "How do I center a div both ways?"],
    [1, "`display: grid; place-items: center;` on the parent"],
    [0, "One line, nice"],
  ]),
  code("code-08", true, [
    [0, "Docker build is 2 GB, how do I shrink it?"],
    [1, "Use a multi-stage build and copy only the output into a slim base image"],
    [2, "Also add node_modules to .dockerignore"],
    [0, "Down to 180 MB"],
  ]),
  code("code-09", true, [
    [0, "Regex to match a semver like 1.2.3?"],
    [1, "`^\\d+\\.\\d+\\.\\d+$` for the simple case"],
    [0, "What about pre-release tags?"],
    [1, "Add `(-[0-9A-Za-z.-]+)?` before the end anchor"],
  ]),
  code("code-10", true, [
    [0, "Why does my Lua script reset the score every round?"],
    [1, "You're declaring score inside the round function, move it to the top of the file"],
    [0, "That was it"],
  ]),
  code("code-11", true, [
    [0, "Best way to debounce a search input in vanilla JS?"],
    [1, "Clear a timeout on each keystroke and set a new one for 300ms"],
    [0, "And cancel the in-flight fetch too?"],
    [1, "Yes, use an AbortController per request"],
  ]),
  mod("mod-01", true, [
    [0, "We keep getting crypto spam in #general from new accounts"],
    [1, "Turn on the verification level that requires a verified phone"],
    [2, "That blocks some genuine users though"],
    [0, "Let's try a 10 minute wait for new members instead"],
  ]),
  mod("mod-02", true, [
    [0, "Should arguing about game balance count as off-topic in #help?"],
    [1, "Only when it derails someone's question"],
    [0, "Then I'll add that wording to rule 4"],
  ]),
  mod("mod-03", true, [
    [0, "User reported for repeated self-promotion, third time this month"],
    [1, "Rules say a 7 day timeout on the third warning"],
    [0, "Applied the timeout and logged it"],
  ]),
  mod("mod-04", true, [
    [0, "Proposal: no unsolicited DMs to new members"],
    [1, "Hard to enforce, we only see what people report"],
    [2, "Still worth having so reports have something to point to"],
    [0, "Adding it as rule 9"],
  ]),
  mod("mod-05", true, [
    [0, "Can we allow trading posts in #marketplace only?"],
    [1, "Yes, and require a price in the post"],
    [0, "Updated the channel description"],
  ]),
  mod("mod-06", true, [
    [0, "Spoiler policy for the new season, how long do we wait?"],
    [1, "One week, then spoilers are allowed outside spoiler tags"],
    [2, "Make it two weeks for the finale"],
    [0, "One week for episodes, two for the finale"],
  ]),
  mod("mod-07", true, [
    [0, "New mod applications: we have 6, need 2"],
    [1, "I'd pick the two who answer most in #help"],
    [0, "Agreed, inviting them to a trial week"],
  ]),
  mod("mod-08", true, [
    [0, "The automod is deleting messages that mention 'free'"],
    [1, "Too broad, change it to 'free nitro' and links together"],
    [0, "Changed, false positives stopped"],
  ]),
  mod("mod-09", true, [
    [0, "Should voice channels have a recording rule?"],
    [1, "Yes, recording needs everyone's consent in the channel"],
    [0, "Adding it to the voice guidelines"],
  ]),
  mod("mod-10", true, [
    [0, "We had three raids this week, all at night UTC"],
    [1, "Can we get a mod in the Americas on the team?"],
    [2, "I'm in Chicago, happy to cover evenings"],
  ]),
];
