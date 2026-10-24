# Fake model rules for e2e

In e2e no model call leaves the machine. The worker's OpenRouter client and its Jev (TypeSafe)
client both point at the fake Slack server in this folder, and @Reintersect runs on a scripted
fixture model inside the worker. This page says what each fake answers, so you can predict the
outcome from the messages your spec sends.

The answers are rules, not judgement. They read the same prompt the real model gets and nothing
else: no clock, no memory between calls, no randomness. The same prompt always gets the same
answer.

## Where the calls go

| Caller | E2E setting | Fake |
| --- | --- | --- |
| Structured chat tasks (OpenRouter) | `AI_BASE_URL`, `AI_KEY=e2e-openrouter-key` | `/__openrouter/api/v1` in `openRouter.ts`, tasks in `modelTasks.ts` |
| Jev (TypeSafe) | `TYPESAFE_BASE_URL`, `TYPESAFE_API_KEY=e2e-typesafe-key` | `/__typesafe/v1/systemone` in `typeSafe.ts` |
| @Reintersect in a circle or a DM | a circle agent model row with `fixture:circle-reply` | `apps/background-jobs/src/ai/fixtureCircleReply.ts`, in the worker |

`packages/dev-stack/src/environment.ts` (`createE2eEnvironment`) sets all of it. Each structuring
task also gets a model id of its own, `reintersect-e2e/<task>`, so a request names its task.

## Two words you can put in a message

| Word | What it does |
| --- | --- |
| `e2e-slow` | Every answer whose prompt contains it waits 1500 ms. `e2e-slow-400` waits 400 ms (10 s at most). In a request to @Reintersect it delays the first step, so the typing indicator stays up. |
| `e2e-unsure` | The message is filed at confidence 0.5, so it shows as unsure and the re-check runs 50 s later and confirms it. |

Neither word counts when messages are matched to a conversation by title.

## Filing a message (assign, re-check, tier two)

For each message to place, the first rule that fits wins:

1. **Already filed.** If the prompt shows the message in a listed conversation or in small talk, it
   stays there. This is what the re-check and the tier two pass see.
2. **Small talk.** The message is only emoji, or it has at most four words and opens with a
   greeting, a thank-you or a laugh: `hi`, `hey`, `hello`, `morning`, `good morning`, `thanks`,
   `thank you`, `cheers`, `lol`, `haha`.
3. **Inline reply.** It goes where the message it replies to is filed, unless that is small talk.
4. **Shared words.** It joins the conversation whose title shares the most words with it. A word
   counts when it has four or more letters and is not one of: about, after, also, been, from, have,
   here, into, just, like, more, need, over, some, than, that, them, then, there, they, this, what,
   when, where, which, will, with, would, your. On a tie the conversation listed first wins.
5. **New conversation.** Otherwise it opens one. The working title is the first eight words of the
   message, 60 characters at most, with a capital first letter and no trailing full stop.

Messages placed in one pass see the conversations opened earlier in the same pass. Confidence is
0.95, or 0.5 with `e2e-unsure`.

Example, into an empty circle:

| Message | Lands in |
| --- | --- |
| `Offsite budget needs approval this week.` | new conversation "Offsite budget needs approval this week" |
| `who approves the offsite budget?` | the same conversation (shares "offsite" and "budget") |
| `morning all` | small talk |
| `The pricing page copy is ready` | new conversation "The pricing page copy is ready" |

The worker's own rules still run on top: an inline reply follows its parent, and a re-check moves
a message only when the new answer is clearly more confident.

## The conversation card

| Task | Answer |
| --- | --- |
| Title | The title the conversation already has. If it has none, the first eight words of the first message in the prompt. A Title Case Title Is Lowercased after its first letter. |
| Where it stands | `Latest: ` followed by the last message, 90 characters at most, always marked worth showing. People still see it only once the conversation is engaged. |
| Status | Waiting on someone when the latest question is an inline reply to their message and they have not written since. Otherwise Discussing. The worker adds Waiting on from its own rules (a question that @mentions or replies to someone) whatever the fake says. |
| Agreed | See below. |

### Agreed

The worker only asks when its own rules see a proposal and an acceptance, so write both:

1. One person proposes: `Let's ship the beta on Friday` (also "we should", "how about", "I
   suggest", "what if we").
2. Someone else accepts: `Agreed, let's do it` (also "sounds good", "works for me", "lgtm", "+1",
   "yes", "go for it").

The fake takes the latest accepting message. The proposal is the message it replies to, else the
latest earlier message from someone else that proposes, else the latest earlier message from
someone else. It answers with that one proposal, as a plan the team commits to, the accepting
message as its acceptance and the proposal's text as the statement. Every later message that
objects ("no", "wait", "but", "I disagree", "not sure about that") is listed as an objection, and
the worker then records no agreement. When only the proposer has spoken it lists no proposal. A
reaction alone is not enough for the fake: someone has to write the acceptance.

The same rule answers Agreed in a direct conversation.

## Promises

The worker picks the messages to read (a commitment such as "I'll", "I will", "on it", "will do",
"let me"). For each one the fake answers, first rule that fits:

| The message | Answer |
| --- | --- |
| may change an open promise, has a change word ("actually", "instead", "can't", "delay", "postpone", "reschedule") and names a day | the open promise re-dated to that day, same text |
| may change an open promise and says "scratch that", "forget it", "never mind", "can't", "won't" | that promise taken back |
| may release an open promise and says "no need", "don't bother", "never mind", "leave it", "skip it" | that promise released |
| commits | a new promise |

- **Text:** the message without its opening "I'll", "I will", "I'm going to", "let me" or "I can
  take", with a capital first letter. `I'll send the deck by Friday` becomes "Send the deck by
  Friday".
- **Due day:** the last weekday named in the message, or `tomorrow`, counted from the message's own
  date in its author's time zone. It is always after that date, so "Friday" said on a Friday is the
  next Friday. No day means no due date.
- **Due time:** `5pm`, `5 pm` or `17:30`. Without one the worker uses 17:00.
- **Made to:** the other person in a direct conversation. In a circle, the authors of the context
  messages the worker shows (up to three before it).

The second read, which checks that each promise's text stands on its own without the chat, finds
every line clear, so it never drops a promise.

### The re-read before a promise is due

The promise stands unless a later line changes it. The newest line that fits wins:

| Later line | Verdict |
| --- | --- |
| The owner says it is done: "sent", "done", "shipped", "fixed", "published" | done |
| The owner names a day with a change word | moved to that day, same text |
| The owner says "scratch that", "forget it", "never mind", "can't", "won't" | closed |
| The person it was made to says "got it" or "received" | done |
| The person it was made to says "no need", "don't bother", "leave it", "skip it" | closed |

It never answers "not a promise".

Fake Jev also answers the two promise question sets (not on a live path yet): it commits when the
line has a commitment, it is conditional when the line has the word "if", playful when it opens
with a laugh, a change when there is an open promise and a change word, done on a completion word.

## Home catch-up brief

One sentence per event, citing that event:

| Event | Sentence | Section |
| --- | --- | --- |
| Agent run | `<Agent> finished <title>`, `<Agent> failed on <title>` or `<Agent> left changes to review for <title>` | agents |
| Decision | `<Name> decided <title>` | decided |
| Sounds agreed | `<title> sounds Agreed` | agreed |
| Status change | `<title> moved to <status>` | moved |
| Call recap | `The recap for <title> is ready` | moved |

Each ends with ` in <circle>.` when the event has a circle. Activity asks no model.

## @Reintersect in a circle or a direct conversation

The agents run on a member's own connected model, never on OpenRouter, so the fake is a fixture
model. Give the asking member (or the workspace) a circle agent model row with provider
`AnthropicClaudeCode` and model id `fixture:circle-reply`. Without that row a mention gets the
"connect a model" reply and no model runs.

The fixture then does two steps through the real loop:

1. Calls one read tool: `ReadDirectMessages` in a direct conversation, `GetCircles` in a circle.
2. Calls `Reply` with:
   ``You asked `<question>` and this is the scripted answer from the Reintersect fixture model.``

`<question>` is the first sentence of the request (160 characters at most), with a mention written
as `@Name`. Assert on "this is the scripted answer from the Reintersect fixture model".

## Imports

| Question | Answer |
| --- | --- |
| Is this Slack channel chat or announcements? | Conversations only (`posts`) when the channel name contains `announce`, `news`, `release` or `changelog`. Everything else is chat. The import asks only about channels its own rules leave undecided. |
| Which person is this imported member? | Nobody: the member stays unsuggested. |
| Is this Discord reply chain a conversation? (Jev) | No. Reply chains are never promoted. |
| Circle naming, review and placement | Unchanged, in `grouping.ts`. |

The backfill files imported history with the placement and card rules above. They depend only on
the prompt, so a run of a few hundred messages files the same way every time.

## Always the quiet answer

These are answered so their jobs finish, and a spec cannot steer them:

| Task | Answer |
| --- | --- |
| Reopens a Decision | unrelated |
| Same topic in another circle | different |
| Can memory answer this question | no |
| Status proposals | none |
| Nightly consolidation | no suggestions |

## When the fake refuses

A request it does not recognise, or a prompt it cannot read, gets a 400 with the reason in the
body and a `[fake model]` or `[fake Jev]` line in the Playwright output. The worker does not retry
a 400, so the job fails at once and the spec fails instead of hanging. The usual cause is a changed
answer schema or a changed prompt layout: update the task in this folder and its `*.vitest.ts`.

The fake recognises a task by the top-level keys of the answer schema in the request (the worker
sends no prompt name or version), and checks them against the `reintersect-e2e/<task>` model id.

## How long the worker waits

These are the worker's own timings, not the fake's. Poll for the outcome; never sleep.

| Step | When |
| --- | --- |
| Filing | about 1 s after a message |
| Re-check | 50 s after a filing that left a message unsure |
| Card refresh (title, where it stands, status, Agreed) | 15 s after the conversation goes quiet, 90 s at most |
| Direct conversation structuring (Agreed, promises) | 20 s after the pair goes quiet, 2 min at most |
| Promises said in a circle | the sweep that runs every minute |
| Promise re-read | the same sweep, for a promise due within 2 hours, overdue by an hour, or with no due date |
| A second Agreed question about the same conversation | 5 minutes after the first |

## Not covered

- Dormant conversation retrieval. Meilisearch has no embedder in e2e, so placement sees live
  conversations only, and the same-topic check never finds a candidate.
- Call topics, call promises and call summaries. They need a recorded call.
- Memory (small talk memory, pair memory, the agents' memory tools). The memory flag and the memory
  job group are off in e2e.
- The proactive checks, status proposals and consolidation run only from the 5 minute sweep or
  nightly and weekly crons, and always get the quiet answer.
- @Reintersect starting a run, a chat, a decision or a call, reacting, and its connection tools.
  The fixture only reads once and replies.
