import type { ChatScriptSource } from "#script/index";

const TRANSCRIPT = `
x001 0:00.0 odile smalltalk | afternoon all
x002 0:20.0 rafe search-latency | search is taking 6 to 8 seconds on the bigger workspaces again, Larch hit it twice today
x003 0:41.0 cosmo search-latency reply=x002 | is it the query or the ranking step?
x004 1:05.0 rafe search-latency reply=x003 | ranking. the rerank call waits for every page of results before it returns anything
x005 1:30.0 tove bramble-links | Hana says the "open in app" link on every mirrored message is driving her team nuts
x006 1:52.0 cosmo bramble-links | we could show it only when the message has something the channel can't render, like a block or a poll
x007 2:10.0 tove bramble-links reply=x006 | yes please, her whole support team lives in that channel. @rafe can you take it?
x008 2:25.0 rafe bramble-links reply=x007 | yep, after the search thing
x009 2:40.0 tove bramble-links hard | 🙏
x010 3:05.0 rafe thumbnail-fix | also images in chat are blurry until you open them, the thumbnail size has been wrong since the layout change
x011 3:20.0 odile thumbnail-fix reply=x010 | ugh I noticed that yesterday
x012 3:35.0 rafe thumbnail-fix | PR for it [ref:github:pr:2142]
x013 4:30.0 tove pricing-debate | ok, pricing. I still think per seat is wrong for us. teams add guests and contractors all the time and they'll hate paying for them
x014 4:52.0 odile pricing-debate | per workspace is easier to sell but we leave money on the table with the 200-person teams
x015 5:10.0 cosmo pricing-debate | per workspace with size bands? 1 to 25, 26 to 100, 100+
x016 5:31.0 tove pricing-debate reply=x015 | bands are seats with extra steps
x017 5:50.0 rafe pricing-debate | guests could just be free. charge for members, never for guests
x018 6:12.0 odile pricing-debate reply=x017 | then everyone becomes a guest
x019 6:25.0 rafe pricing-debate hard | lol fair
x020 6:48.0 cosmo pricing-debate | the assistant told me we have 340 paying seats right now, is that even right?
x021 7:10.0 tove pricing-debate reply=x020 | no, it's 212. no idea where it got 340
x022 7:32.0 rafe assistant-vs-runs reply=x020 topic | fwiw the in-chat assistant isn't built to dig. it does one quick lookup and either answers or hands off to a full agent run
x023 7:51.0 odile assistant-vs-runs reply=x022 | so it only searches what's already in the workspace, and a run goes further?
x024 8:12.0 rafe assistant-vs-runs reply=x023 | right. a run loops: fetch something, check it, fetch more, until it has the whole answer. the quick one makes a snap call
x025 8:30.0 cosmo assistant-vs-runs | tough balance between fast and thorough
x026 8:52.0 tove assistant-vs-runs | could it say it's checking and start a run on its own when it isn't sure?
x027 9:10.0 rafe assistant-vs-runs reply=x026 | that's the plan, it just can't tell when it's unsure yet
x028 9:40.0 odile pricing-debate | back to pricing. what do Linear and Notion do for guests?
x029 10:02.0 cosmo pricing-debate reply=x028 | Linear charges members only and guests are free with limits. Notion charges guests past a cap
x030 10:25.0 tove pricing-debate | members only with a guest cap is the cleanest version of per seat I can live with
x031 10:48.0 cosmo ios-keyboard attach=image:keyboard-covers-composer.png | WE FOUND A NEW BUG. on iOS the keyboard covers the composer when you reply from a notification
x032 11:05.0 cosmo ios-keyboard | repro: open any chat from a push and tap reply
x033 11:12.0 cosmo ios-keyboard attach=video:keyboard-repro.mov | check this out
x034 11:40.0 odile ios-keyboard reply=x031 | same on my phone
x035 12:02.0 odile android-uploads attach=image:upload-failed.png | different one: photos from the Android app fail to upload when you pick more than three
x036 12:20.0 rafe android-uploads reply=x035 | the size or the count?
x037 12:41.0 odile android-uploads reply=x036 | count. three is fine, four fails every time
x038 12:55.0 rafe thumbnail-fix | thumbnail fix is live, images are sharp in the stream now
x039 13:15.0 rafe pricing-debate | on bands: most of our pilots are 10 to 40 people, so bands would put them all in one tier anyway
x040 13:38.0 tove pricing-debate reply=x039 | which argues for members only, not bands
x041 13:55.0 odile pricing-debate | what number though. 12 a member?
x042 14:16.0 cosmo pricing-debate | 12 feels low for something that replaces the standup and half of our tracker
x043 14:35.0 tove pricing-debate reply=x042 | that's the pitch, not the price
x044 14:48.0 rafe pricing-debate hard | 😂
x045 15:02.0 cosmo smalltalk | WE ARE A SAAS COMPANY NOW
x046 15:06.0 odile smalltalk | MONETISE THE VIBES
x047 15:10.0 rafe smalltalk hard | PER SEAT PER VIBE
x048 15:21.0 tove smalltalk hard | me waiting for the pricing spreadsheet to load
x049 16:05.0 tove thumbnail-fix | oh nice, the image fix landed
x050 16:08.0 rafe thumbnail-fix | shoutout me
x051 16:20.0 cosmo thumbnail-fix | neat
x052 16:45.0 tove pricing-debate | if guests are free we need a hard cap or someone will run a 300-person community on the base plan
x053 17:05.0 odile pricing-debate reply=x052 | cap at 10 guests per workspace on the base plan?
x054 17:30.0 rafe recap-idea reply=x053 topic | oh wait, this reminds me of a feature idea I had
x055 17:42.0 rafe recap-idea | a weekly recap each circle writes itself: what got decided, what's stuck, who's waiting on whom. posted every monday
x056 18:05.0 cosmo recap-idea | that's a good one. anyone who was out could catch up in a minute
x057 18:20.0 tove recap-idea reply=x055 | and it shows off structuring without anyone opening a conversation
x058 18:40.0 odile pricing-debate | ok but 10 guests, yes or no
x059 18:52.0 tove pricing-debate reply=x058 | yes for now
x060 19:30.0 cosmo reseller-notes | Reseller notes from the Copperline call: • they resell tools to about 40 design agencies • they want a white-label workspace per agency • revenue share, not wholesale • agencies switch tools every 6 to 12 months, so setup has to be quick
x061 19:55.0 tove reseller-notes reply=x060 | white-label is a big ask this early
x062 20:10.0 cosmo reseller-notes reply=x061 | agreed, I told them a shared circle per agency first
x063 20:40.0 rafe bramble-links | link change is done, it only shows on blocks and polls now [ref:github:pr:2144]
x064 21:10.0 tove bramble-links | @cosmo can you let the Bramble folks know? and check whether their customer channel needs the same thing
x065 21:30.0 cosmo bramble-links reply=x064 | on it
x066 22:00.0 rafe ios-keyboard | keyboard one is the safe area inset, we read it before the keyboard finishes animating. fixing
x067 22:20.0 cosmo ios-keyboard hard | ty
x068 23:10.0 odile pricing-debate | so where are we: members only, guests free up to 10, price somewhere between 12 and 18?
x069 23:35.0 cosmo pricing-debate | and annual gets two months free
x070 23:58.0 rafe pricing-debate reply=x069 | two months is a lot when we're this early. one?
x071 24:20.0 tove pricing-debate | let's test 15 a member with one month free on annual with the next three pilots
x072 24:41.0 odile pricing-debate hard | works for me
x073 25:00.0 cosmo pricing-debate hard | 👍
x074 25:30.0 rafe android-uploads | android uploads: we fire them all at once and the fourth hits the rate limit. queueing them
x075 25:50.0 odile android-uploads reply=x074 | nice catch
x076 26:30.0 cosmo smalltalk | coffee run, anyone?
x077 26:35.0 tove smalltalk | oat flat white pls
x078 26:40.0 rafe smalltalk hard | same
x079 29:30.0 odile search-latency | is anyone on the slow lookups for the big accounts? their admin asked me again
x080 29:52.0 rafe search-latency reply=x079 | me, now that the link change is out. it's the rerank step waiting on every page
x081 30:10.0 rafe search-latency reply=x004 attach=image:rerank-trace.png |
x082 30:25.0 odile search-latency hard | 👀
x083 31:00.0 rafe search-latency | plan: stream the first page as soon as it's ranked and rerank the rest after
x084 31:22.0 cosmo search-latency reply=x083 | will the order jump when the rest lands?
x085 31:45.0 rafe search-latency reply=x084 | only below the fold, the first ten never move
x086 32:30.0 tove pricing-debate | one more pricing thing: do we show the price on the site or keep it "talk to us" for now?
x087 32:52.0 cosmo pricing-debate reply=x086 | show it. "talk to us" at 15 a member looks shady
x088 33:10.0 odile pricing-debate | +1, public price
x089 33:40.0 tove recap-idea | @rafe for the weekly recap, would it go in the circle chat or as a notification?
x090 34:02.0 rafe recap-idea reply=x089 | in the chat, as a message from the assistant, so people can reply to it
x091 34:30.0 cosmo reseller-notes | Copperline replied, they're fine starting with a shared circle per agency
x092 34:48.0 tove reseller-notes reply=x091 | great, can you set up the first one with them next week?
x093 35:05.0 cosmo reseller-notes reply=x092 | yep
x094 35:40.0 odile ios-keyboard | keyboard fix works on my phone 🎉 [ref:github:pr:2146]
x095 35:55.0 cosmo ios-keyboard hard | 🙌
x096 36:30.0 rafe thumbnail-fix | btw the thumbnails look fine on android now too, checked on mine
x097 36:50.0 tove smalltalk | ok I'm off to the dentist, back in an hour
x098 36:58.0 odile smalltalk hard | good luck
`;

export const ACTIVE_DRIFT: ChatScriptSource = {
  id: "active-drift",
  title: "A busy conversation keeps getting interrupted",
  description:
    "A long pricing debate is interrupted by new bugs, a feature idea, a pasted note, a side explanation and banter, while older threads come back in other words and short exclamations react to a fix from minutes before.",
  startAt: "2026-10-20T16:00:00.000Z",
  circles: [{ id: "product", name: "Product", source: "native" }],
  people: [
    { id: "tove", name: "Tove", kind: "member" },
    { id: "rafe", name: "Rafe", kind: "member" },
    { id: "odile", name: "Odile", kind: "member" },
    { id: "cosmo", name: "Cosmo", kind: "member" },
  ],
  conversations: [
    {
      key: "pricing-debate",
      circleId: "product",
      title: "Charging per member or per workspace",
    },
    { key: "search-latency", circleId: "product", title: "Slow search on large workspaces" },
    {
      key: "bramble-links",
      circleId: "product",
      title: "Open in app link on every mirrored message",
    },
    { key: "thumbnail-fix", circleId: "product", title: "Blurry image thumbnails in chat" },
    {
      key: "assistant-vs-runs",
      circleId: "product",
      title: "How the quick assistant differs from agent runs",
    },
    { key: "ios-keyboard", circleId: "product", title: "Keyboard covers the composer on iOS" },
    {
      key: "android-uploads",
      circleId: "product",
      title: "Android photo uploads fail above three photos",
    },
    { key: "recap-idea", circleId: "product", title: "A weekly recap each circle writes itself" },
    {
      key: "reseller-notes",
      circleId: "product",
      title: "Reseller notes from the Copperline call",
    },
  ],
  transcript: TRANSCRIPT,
  events: [],
  expectations: {
    status: [
      {
        atMs: 492_000,
        conversation: "assistant-vs-runs",
        phase: "discussing",
        waitingOn: [],
        why: "Rafe answered Odile and she never closed it",
      },
      {
        atMs: 550_000,
        conversation: "assistant-vs-runs",
        phase: "discussing",
        waitingOn: [],
        why: "Rafe answered Tove and she never closed it",
      },
      {
        atMs: 775_000,
        conversation: "thumbnail-fix",
        phase: "discussing",
        waitingOn: [],
        line: "Rafe says the thumbnail fix is live, nobody has confirmed it yet",
        why: "Rafe said the fix is live and nobody acknowledged it yet",
      },
      {
        atMs: 965_000,
        conversation: "thumbnail-fix",
        phase: "done",
        waitingOn: [],
        line: "The thumbnail fix is live and images are sharp in the stream",
        why: "Tove acknowledged Rafe's fix",
      },
      {
        atMs: 1_270_000,
        conversation: "bramble-links",
        phase: "waiting",
        waitingOn: ["cosmo"],
        why: "Rafe said the change is done, then Tove asked Cosmo to tell Bramble",
      },
      {
        atMs: 1_320_000,
        conversation: "ios-keyboard",
        phase: "doing",
        waitingOn: [],
        line: "Rafe found the safe area inset bug and is fixing it",
        why: "Rafe said he's fixing it",
      },
      {
        atMs: 1_340_000,
        conversation: "ios-keyboard",
        phase: "doing",
        waitingOn: [],
        why: "Cosmo's thanks doesn't change it",
      },
      {
        atMs: 1_530_000,
        conversation: "android-uploads",
        phase: "doing",
        waitingOn: [],
        line: "Rafe is queueing uploads so the fourth photo stops hitting the rate limit",
        why: "Rafe said he's queueing them",
      },
      {
        atMs: 1_550_000,
        conversation: "android-uploads",
        phase: "doing",
        waitingOn: [],
        why: "Odile's nice catch doesn't change it",
      },
      {
        atMs: 2_190_000,
        conversation: "thumbnail-fix",
        phase: "done",
        waitingOn: [],
        why: "A later note that Android looks fine too doesn't reopen it",
      },
    ],
    agreed: [],
    proactive: [],
  },
  mistakes: [],
};
