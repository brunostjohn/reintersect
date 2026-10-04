import type { ConnectSeedContext } from "./types";
import { earlier, later } from "./connectStatesKit";
import { AUSTIN_MEMBER, BRUNO_OWNER, pairAuthors, seedReintersectPair } from "./connectStatesPair";

export const seedAcmePartners = (context: ConnectSeedContext) => {
  const { bruno, austin, fabia } = pairAuthors(context);
  const roadmapAt = earlier(context.now, { days: 20 });
  const keysAt = earlier(context.now, { days: 6 });
  const feedbackAt = earlier(context.now, { days: 3 });

  return seedReintersectPair(context, {
    key: "acme",
    title: "Reintersect peer, active",
    name: "Acme partners",
    slug: "acme-partners",
    emoji: "🧨",
    createdAt: earlier(context.now, { days: 25 }),
    connectedAt: earlier(context.now, { days: 16 }),
    joinedAt: earlier(context.now, { days: 14 }),
    peerCircle: true,
    hostMembers: [BRUNO_OWNER, AUSTIN_MEMBER],
    conversations: [
      {
        key: "acme-roadmap",
        author: bruno,
        title: "Shared roadmap for the Acme integration",
        body: [
          "Here is the plan we agreed on the call: webhooks first, then the bulk export, then SSO.",
          "I'll keep this conversation updated as the dates firm up.",
        ],
        at: roadmapAt,
        carry: "backfill",
        replies: [
          {
            key: "acme-roadmap-austin",
            author: austin,
            text: "I added the webhook milestones and the staging endpoints to the plan.",
            at: later(roadmapAt, { hours: 1 }),
            carry: "backfill",
          },
        ],
      },
      {
        key: "acme-keys",
        author: austin,
        title: "Sandbox API keys for the pilot",
        body: [
          "Keys for the pilot environment are in the shared vault under Acme / pilot.",
          "They only work against the staging endpoints.",
        ],
        at: keysAt,
        replies: [
          {
            key: "acme-keys-fabia",
            author: fabia,
            text: "Got them, thanks. Do they expire?",
            at: later(keysAt, { hours: 2 }),
          },
          {
            key: "acme-keys-bruno",
            author: bruno,
            text: "They last 90 days. We'll rotate them before the pilot ends.",
            at: later(keysAt, { hours: 3 }),
            repliesTo: "acme-keys-fabia",
          },
          {
            key: "acme-keys-fabia-monday",
            author: fabia,
            text: "Perfect, the pilot starts on Monday.",
            at: later(keysAt, { days: 1 }),
          },
        ],
      },
      {
        key: "acme-feedback",
        author: fabia,
        title: "Pilot feedback from week one",
        body: [
          "Overall the webhooks have been solid. Two things came up.",
          "Retries fire too quickly after a timeout, and the export skips archived projects.",
        ],
        at: feedbackAt,
        replies: [
          {
            key: "acme-feedback-bruno",
            author: bruno,
            text: "Thanks, this is really useful. The retry fix is already in review.",
            at: later(feedbackAt, { hours: 3 }),
          },
          {
            key: "acme-feedback-internal",
            author: austin,
            text: "The retry fix is the one from last sprint. Let's ship it before Friday so we have something to show at their next check-in.",
            at: later(feedbackAt, { hours: 4 }),
            internal: true,
          },
        ],
      },
    ],
  });
};

export const seedUmbrella = (context: ConnectSeedContext) => {
  const { bruno, fabia } = pairAuthors(context);
  const pausedAt = earlier(context.now, { days: 5 });
  const paused = {
    status: "paused",
    pausedUntil: later(pausedAt, { days: 30 }),
    updatedAt: pausedAt,
  } as const;
  const rolloutAt = earlier(context.now, { days: 20 });

  return seedReintersectPair(context, {
    key: "umbrella",
    title: "Lapsed workspace, both sides paused",
    name: "Umbrella",
    slug: "umbrella",
    emoji: "🌂",
    createdAt: earlier(context.now, { days: 35 }),
    connectedAt: earlier(context.now, { days: 34 }),
    joinedAt: earlier(context.now, { days: 33 }),
    peerCircle: true,
    hostMembers: [BRUNO_OWNER],
    hostPeer: { ...paused, statusReason: "subscription_lapsed" },
    joinedPeer: { ...paused, statusReason: "host_subscription_lapsed" },
    conversations: [
      {
        key: "umbrella-rollout",
        author: bruno,
        title: "Rollout plan for the Umbrella field teams",
        body: [
          "We start with the two EU field teams next month.",
          "Each team gets a named contact on our side for the first four weeks.",
        ],
        at: rolloutAt,
        replies: [
          {
            key: "umbrella-rollout-fabia",
            author: fabia,
            text: "Our Berlin team is ready whenever you are. I'll send over the contact list.",
            at: later(rolloutAt, { days: 1 }),
          },
          {
            key: "umbrella-rollout-bruno",
            author: bruno,
            text: "Thanks, that works for us.",
            at: later(rolloutAt, { days: 1, hours: 2 }),
            repliesTo: "umbrella-rollout-fabia",
          },
        ],
      },
    ],
  });
};

export const seedInitech = (context: ConnectSeedContext) => {
  const { bruno, austin, fabia } = pairAuthors(context);
  const disconnectedAt = earlier(context.now, { days: 3 });
  const coverSheetsAt = earlier(context.now, { days: 25 });

  return seedReintersectPair(context, {
    key: "initech",
    title: "Disconnected peer, read-only copy",
    name: "Initech",
    slug: "initech",
    emoji: "📠",
    createdAt: earlier(context.now, { days: 32 }),
    connectedAt: earlier(context.now, { days: 31 }),
    joinedAt: earlier(context.now, { days: 30 }),
    peerCircle: true,
    hostMembers: [BRUNO_OWNER, AUSTIN_MEMBER],
    cancelledAt: disconnectedAt,
    joinedPeer: {
      status: "disconnected",
      statusReason: "disconnected_by_host",
      disconnectedAt,
      updatedAt: disconnectedAt,
    },
    conversations: [
      {
        key: "initech-cover-sheets",
        author: bruno,
        title: "New cover sheets for the TPS reports",
        body: [
          "Every report that leaves this circle now goes out with the new cover sheet.",
          "The template is pinned at the top of the circle.",
        ],
        at: coverSheetsAt,
        replies: [
          {
            key: "initech-cover-sheets-fabia",
            author: fabia,
            text: "Noted. Could we also get the template as a PDF?",
            at: later(coverSheetsAt, { hours: 2 }),
          },
          {
            key: "initech-cover-sheets-austin",
            author: austin,
            text: "Uploading the PDF version now.",
            at: earlier(disconnectedAt, { seconds: 20 }),
            carry: "cancelled",
          },
        ],
      },
      {
        key: "initech-email",
        author: bruno,
        title: "Keeping Initech updates in email for now",
        body: [
          "We disconnected the shared circle while their team reorganises.",
          "Their copy stays readable on their side, and nothing new goes across.",
        ],
        at: earlier(context.now, { days: 1 }),
        carry: "local",
      },
    ],
  });
};

export const seedHooli = (context: ConnectSeedContext) => {
  const { bruno, fabia } = pairAuthors(context);
  const revokedAt = earlier(context.now, { days: 6 });
  const revoked = { status: "revoked", disconnectedAt: revokedAt, updatedAt: revokedAt } as const;
  const handoverAt = earlier(context.now, { days: 45 });
  const benchmarksAt = earlier(context.now, { days: 20 });

  return seedReintersectPair(context, {
    key: "hooli",
    title: "Revoked connection",
    name: "Hooli",
    slug: "hooli",
    emoji: "🌀",
    createdAt: earlier(context.now, { days: 55 }),
    connectedAt: earlier(context.now, { days: 54 }),
    joinedAt: earlier(context.now, { days: 52 }),
    peerCircle: true,
    hostMembers: [BRUNO_OWNER],
    connectionStatus: "revoked",
    revokedAt,
    hostPeer: revoked,
    joinedPeer: revoked,
    conversations: [
      {
        key: "hooli-handover",
        author: bruno,
        title: "Box integration handover",
        body: [
          "Everything Hooli needs for the Box integration is in this conversation.",
          "Ask here if anything is unclear.",
        ],
        at: handoverAt,
        replies: [
          {
            key: "hooli-handover-fabia",
            author: fabia,
            text: "Handover received. Thanks for the walkthrough.",
            at: later(handoverAt, { days: 1 }),
          },
        ],
      },
      {
        key: "hooli-benchmarks",
        author: fabia,
        title: "Compression benchmarks from our side",
        body: [
          "We reran the benchmarks on the new corpus.",
          "The numbers are about 8% better than last quarter.",
        ],
        at: benchmarksAt,
        replies: [
          {
            key: "hooli-benchmarks-bruno",
            author: bruno,
            text: "Great result. We'll add it to the joint report.",
            at: later(benchmarksAt, { hours: 2 }),
          },
        ],
      },
    ],
  });
};

export const seedPiedPiper = (context: ConnectSeedContext) => {
  const { bruno, fabia } = pairAuthors(context);
  const goneAt = earlier(context.now, { days: 9 });
  const resultsAt = earlier(context.now, { days: 50 });
  const checklistAt = earlier(context.now, { days: 30 });

  return seedReintersectPair(context, {
    key: "pied-piper",
    title: "Gone peer, their circle was deleted",
    name: "Pied Piper",
    slug: "pied-piper",
    emoji: "🎶",
    createdAt: earlier(context.now, { days: 65 }),
    connectedAt: earlier(context.now, { days: 64 }),
    joinedAt: earlier(context.now, { days: 62 }),
    peerCircle: false,
    hostMembers: [BRUNO_OWNER],
    joinedPeer: { status: "gone", statusReason: "circle_deleted", updatedAt: goneAt },
    conversations: [
      {
        key: "pied-piper-results",
        author: fabia,
        title: "Middle-out compression results",
        body: [
          "The Weissman score is up to 5.2 on the new corpus.",
          "Full numbers are in the benchmark doc.",
        ],
        at: resultsAt,
        replies: [
          {
            key: "pied-piper-results-bruno",
            author: bruno,
            text: "That's a big jump. Can you share the corpus so we can reproduce it?",
            at: later(resultsAt, { hours: 3 }),
          },
        ],
      },
      {
        key: "pied-piper-checklist",
        author: bruno,
        title: "Launch checklist for the joint demo",
        body: [
          "The demo is on the 14th. Here's what each side owns.",
          "We handle the hosting, you bring the dataset.",
        ],
        at: checklistAt,
        replies: [
          {
            key: "pied-piper-checklist-fabia",
            author: fabia,
            text: "The dataset is ready. We'll upload it the day before.",
            at: later(checklistAt, { hours: 5 }),
          },
        ],
      },
    ],
  });
};
