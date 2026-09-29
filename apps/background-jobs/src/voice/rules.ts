export const AI_WORDS = [
  "actually",
  "additionally",
  "align with",
  "bolstered",
  "boasts",
  "breathtaking",
  "crucial",
  "deep dive",
  "delve",
  "emphasizing",
  "enduring",
  "enhance",
  "foster",
  "game-changer",
  "garner",
  "groundbreaking",
  "highlight",
  "interplay",
  "intricacies",
  "intricate",
  "landscape",
  "leverage",
  "meticulous",
  "pivotal",
  "quietly",
  "renowned",
  "robust",
  "seamless",
  "showcase",
  "stunning",
  "tapestry",
  "testament",
  "underscore",
  "valuable",
  "vibrant",
] as const;

export const DASH_FORMS = [/\u2014/, /\u2013/, /\s-{1,2}\s/, /\S--\S/];

export const CONTRASTS = [/\bnot (?:just |only |merely )?[^,]{1,40},? but\b/i, /,\s*not\s+[^,]+$/i];

export const RESTATED_CONTRAST =
  /\b(?:(?:it|that|this|they)(?:'s|'re| is| are| was| were) not|(?:is|are|was|were)(?:n't| not))(?: just| only| merely| simply)? [^,;]{1,40}[,;] (?:it|that|this|they)(?:'s|'re| is| are| was| were)\b/i;

export const CONTRAST_EXCEPTIONS = [
  /\bnot (?:sure|yet|really|quite|always|necessarily|certain|entirely|exactly|much|too|ideal|perfect|great|bad|ready|to mention)\b/i,
  /\b(?:do|does|did|can|could|would|should|will|have|has|had|must|might|may|am) not\b/i,
  /\bbut (?:i|we|you|it|they|he|she|that|this|there|let's|can|could|should|would|will|might|may|must|still|so)\b/i,
];

export const STAGED_OPENER =
  /^(?:here's|here is|the|that's|that is|this is|short answer|long answer|bottom line|long story short|tl;?dr|real talk|plot twist|spoiler|honestly|in short|good news|bad news|key takeaway|takeaway|upshot)\b[^:\n.!?]{0,30}:[ \t]+\S/i;

export const STOCK_PHRASES = [
  "great question",
  "good question",
  "excellent question",
  "certainly!",
  "absolutely!",
  "of course!",
  "you're absolutely right",
  "i hope this helps",
  "hope this helps",
  "i hope that helps",
  "hope that helps",
  "let me know if you",
  "happy to help",
  "glad to help",
  "i'd be happy to",
  "feel free to",
  "don't hesitate to",
  "let's dive in",
  "let's dive into",
  "let's break this down",
  "here's what you need to know",
  "without further ado",
  "in conclusion",
] as const;

export const BOLD_LABEL = /(?:\*\*|__)[^*_\n]{1,40}(?::(?:\*\*|__)|(?:\*\*|__):)/;

export const EMOJI_PATTERN = /\p{Extended_Pictographic}|:[a-z0-9_+-]+:/u;

export const EMOJI_GRAPHEME = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;
