import type { ScorerThresholds, ScorerWeights } from "./types.ts";

export const SCORER_VERSION = "2026-10-10.2";

export const DEFAULT_SCORER_WEIGHTS: ScorerWeights = {
  card: {
    bias: -1,
    simCard: 3,
    simLast: 1.5,
    recency: 1.5,
    logAgeHours: -0.75,
    authorInCard: 0.5,
    addressesParticipant: 0.75,
    turnTaking: 1.25,
    refJaccard: 2.5,
    refRelated: 0.5,
    sameAuthorPrev: 1.5,
    reactionParent: 2.5,
    reactionPrevious: 1,
    openQuestionToAuthor: 2,
    lexicalTfidf: 1,
    retrieved: -0.25,
    retrievalRankInv: 0.75,
  },
  inBatch: {
    bias: -1.5,
    simTarget: 3,
    gapDecay: 1,
    sameAuthor: 1.25,
    replyTo: 3,
    addressed: 1,
  },
  new: {
    bias: -0.5,
    maxSim: -3,
    question: 0.75,
    proposal: 0.5,
    newReference: 1,
    length: 1,
    noCards: 3,
  },
  smalltalk: {
    bias: -1.5,
    smalltalkAct: 3,
    reactionOnly: 0.75,
    short: 0.25,
    workAct: -1.5,
    prevSmalltalk: 1,
  },
};

export const DEFAULT_SCORER_THRESHOLDS: ScorerThresholds = {
  accept: 0.75,
  margin: 0.25,
  provisional: 0.5,
};
