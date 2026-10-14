export const CARD_FEATURES = [
  "simCard",
  "simLast",
  "recency",
  "logAgeHours",
  "authorInCard",
  "addressesParticipant",
  "turnTaking",
  "refJaccard",
  "refRelated",
  "sameAuthorPrev",
  "reactionParent",
  "reactionPrevious",
  "openQuestionToAuthor",
  "lexicalTfidf",
  "retrieved",
  "retrievalRankInv",
] as const;

export const IN_BATCH_FEATURES = [
  "simTarget",
  "gapDecay",
  "sameAuthor",
  "replyTo",
  "addressed",
] as const;

export const NEW_FEATURES = [
  "maxSim",
  "question",
  "proposal",
  "newReference",
  "length",
  "noCards",
] as const;

export const SMALLTALK_FEATURES = [
  "smalltalkAct",
  "reactionOnly",
  "short",
  "workAct",
  "prevSmalltalk",
] as const;
