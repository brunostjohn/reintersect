export const QUESTION_MARK = /\?/;

export const INTERROGATIVE =
  /\b(?:who|what|what's|whats|when|where|why|how|which|whose|can|could|should|would|will|do|does|did|is|are|was|were|has|have|any|anyone|anybody|someone|somebody|shall|may|might|isn't|aren't|didn't|don't|doesn't|won't|wont|wdyt|thoughts|ok|okay|right|agreed|want|wanna|need|mind)\b/;

export const QUESTION_OPENER =
  /^(?:who|what|what's|whats|when|where|why|how|which|whose|can|could|should|would|will|do|does|did|is|are|was|were|has|have|any|anyone|anybody|someone|somebody|shall|may|might|isn't|aren't|didn't|don't|doesn't|wdyt)\b/;

export const REQUEST =
  /\b(?:can|could|would|will) (?:you|u|someone|somebody|anyone|anybody)\b|\b(?:please|pls|plz)\b|(?:^|[.!?;:]\s*)(?:send|take a look|have a look|look at|check|review|read|share|ping|grab|post|add|fix|update|change|open|use|try|run|book|make|drop|remove|put|write|draft|schedule|follow up|email)\b|\b(?:take a look|have a look)\b|\bcan i (?:see|get|have|grab)\b|\bmind (?:taking|checking|looking|reviewing)\b/;

export const ROOM_CUE =
  /\b(?:does|do|did|can|could|would|will|has|have|is|are) (?:anyone|anybody|someone|somebody|everyone|everybody|any of you|one of you)\b|^(?:anyone|anybody|someone|somebody|everyone|everybody)\b[^.!]*\?|\b(?:anyone|anybody|someone|somebody) (?:know|knows|have|has|got|seen|tried|used|run into|ran into|hit|around|free|able|want|wanna|mind|else|please|pls|plz)\b|\bwho (?:knows|has|can|could|would|wants|owns|remembers|here)\b|\bany (?:ideas?|thoughts|clues?|suggestions|tips|pointers|takers|volunteers|advice)\b/;

export const GROUP_QUESTION =
  /(?:^|[.!?;:]\s*)(?:(?:ok|okay|so|also|and|but|then|hmm|one more|quick one),?\s+)?(?:do|did|can|could|should|shall|would|will|are|were|have) we\b/;

export const ANSWER_OPENER = /^(?:yes|yep|yeah|yup|ya|yea|no|nope|nah)\b/;

export const PROPOSAL =
  /\b(?:proposal|propose|proposing|what if we|how about|why don't we|why dont we|let's|lets|we should|we could|i'd suggest|i suggest|suggestion|maybe we|should we|we can just|i'd go with|i'd keep|i vote|my vote)\b/;

export const AGREEMENT =
  /^(?:yes|yep|yeah|yup|ya|yea|sure|agreed|agree|same|exactly|correct|true|deal|fair|fine|sgtm|lgtm|works for me|sounds good|sounds great|makes sense|ship it|perfect|love it|love that|good call|good catch|totally|absolutely|for sure|definitely|approved|go for it|go ahead|yes please|looks good|looks great)\b|(?:^|\s)\+1\b|\b(?:i agree|agreed|sounds good|works for me|makes sense|lgtm|sgtm|ship it|good call|on board|fine by me|i'm in|im in|approved|go for it|let's do it|lets do it|looks good|looks great|good to go|i like (?:that|this|it)|(?:is|sounds) fine)\b/;

export const AGREEMENT_SEEKING =
  /\b(?:agreed|ok|okay|sound good|sounds good|good with (?:this|that|it)|fine with (?:this|that|it)|everyone (?:ok|good|happy|in)|any objections|objections|all good|we good|good to go)\s*\?/;

export const DISAGREEMENT =
  /^(?:no|nope|nah|hmm+|meh|wait)\b|^-1\b|\b(?:i don't think|i dont think|not convinced|i disagree|disagree|rather not|push back|not a fan|don't love|dont love|won't work|wont work|not sure (?:about|that)|i'm not sure|im not sure|too (?:long|low|high|much|risky|early|late|expensive|slow))\b|^but\b/;

export const ACKNOWLEDGEMENT =
  /^(?:ok|okay|k|kk|got it|noted|cool|nice|great|thanks|thank you|thx|ty|cheers|ah|ahh|oh|i see|right|gotcha|understood|roger|alright)\b/;

export const COMMITMENT =
  /\b(?:i'll|i will|i'm on it|im on it|on it|will do|i can take|taking this|let me|lemme|i'm going to|im going to|doing it now|doing it today|will fix|will check|will look|i got this|i've got this|on my list)\b/;

const PROMISE_VERBS =
  "send|get|do|check|look|grab|bring|share|post|ping|write|fix|review|book|call|email|text|drop|pick|make|set|sort|handle|follow|update|take|finish|ship|push|merge|deploy|test|draft|put|circle|loop|reach|chase|confirm|pay|order|buy|cover|join|run|read|ask|tell|forward|upload|add|clean|prep|prepare|organise|organize|schedule|sign|submit|file|print|swing|stop|pop|head|try";

const PROMISE_FILLERS =
  "(?:also|just|def|definitely|totally|probably|prob|still|actually|really|literally|gonna|then|now|first|quickly|try and|try to)";

export const INFORMAL_COMMITMENT = new RegExp(
  [
    `\\b(?:i'm|im|i am|i'mma|imma|ima)\\s+(?:${PROMISE_FILLERS}\\s+){0,2}(?:going to|gonna|gunna|about to)\\s+(?!(?:need|be|have|miss|die|cry|lose|love|hate|go)\\b)\\w+`,
    `\\b(?:i'mma|imma|ima)\\s+(?:${PROMISE_FILLERS}\\s+){0,2}(?:${PROMISE_VERBS})\\b`,
    `\\b(?:i'll|ill|i will|i shall)\\s+(?:${PROMISE_FILLERS}\\s+){0,2}(?:${PROMISE_VERBS})\\b`,
    `^(?:(?:yep|yeah|yes|ya|ok|okay|sure|k|kk|np|no prob|no problem)[,!.]?\\s+)?(?:will|gonna|gunna|can)\\s+(?:${PROMISE_FILLERS}\\s+){0,2}(?:${PROMISE_VERBS})\\b`,
  ].join("|"),
);

export const PROMISE_CHANGE =
  /\b(?:can't|cant|cannot|can not|won't|wont|will not|not going to|no longer|not able to|unable to|scratch that|forget it|forget that|never mind|nevermind|nvm|after all|hand (?:it|this|that) back|back out|backing out|pull out|pulling out|call it off|cancel|cancelled|canceled|cancelling|canceling|have to pass|not happening|instead|actually|slip|slips|slipping|slipped|push (?:it|this|that) (?:back|to|out)|pushing (?:it|this|that) (?:back|to|out)|move (?:it|this|that) to|moving (?:it|this|that) to|delay|delayed|postpone|postponed|reschedule|rescheduled|running late|change of plan|make it|rather than|no can do|earliest|best i can do)\b/;

export const PROMISE_RELEASE =
  /\b(?:no need|not needed|no longer need(?:ed|s)?|(?:don't|dont|do not|doesn't|doesnt|does not|won't|wont|will not) need|don't bother|dont bother|don't worry about it|dont worry about it|never mind|nevermind|nvm|forget it|forget about it|leave it|skip it)\b/;

export const PROMISE_NOT_RELEASE =
  /\b(?:need to (?:rush|hurry|reply|respond|answer|apologise|apologize|worry|explain|decide)|no rush|need (?:(?:it|that|this|them|those|one|anything) )?(?:today|tonight|tomorrow|yet|just yet|right now|right away|straight away|immediately|urgently|soon|until|till|before|by|for now|at the moment|this (?:week|morning|afternoon|evening|month)))\b/;

export const COMPLETION =
  /\b(?:done|merged|shipped|deployed|fixed|landed|pushed|released|finished|published|booked|scheduled|resolved|sorted|sent|it's live|is live|went out|live now|all set|approved)\b|✅|\u{1F680}/u;

export const STATUS_UPDATE =
  /^(?:fyi|heads up|update|status|quick update|progress|eta)\b|\b(?:so far|still|currently|right now|now at|down to|up to|in progress|working on|looking into|is up|pr up|is in|blocked|halfway|almost|going up|on staging|in review|rerunning|running|drafting|exporting)\b|\d+(?:\.\d+)?%/;

export const AFFIRMATIVE =
  /^(?:yes|yep|yeah|yup|ya|yea|sure|ok|okay|k|kk|alright|cool|nice|great|roger|gotcha|right|done deal|let's go|lets go|do it|on it|will do)\b/;

export const GREETING =
  /^(?:morning|good morning|gm|hi|hey|hello|hiya|yo|night|good night|gn|bye|cya|see ya|see you|later|brb|back|afk|heading out|happy (?:friday|monday|birthday)|congrats|congratulations|welcome)\b/;

export const THANKS = /^(?:thanks|thank you|thx|ty|cheers|tysm)\b/;

export const LAUGHTER =
  /^(?:lol|lmao|haha+|hehe+|omg|rofl|lolol)\b|\u{1F602}|\u{1F923}|\u{1F605}|\u{1F62D}/u;

export const SMALLTALK_TOPIC =
  /\b(?:lunch|coffee|weekend|ramen|pizza|beer|drinks|birthday|holiday|vacation|weather|movie|match|playlist|song|wifi|oat milk|snacks|cake|dinner|breakfast|gym|football|leftover)\b|\u{1F382}|\u{1F355}|\u{1F35C}|☕|\u{1F37B}/u;

export const AGREEMENT_EMOJI = /\u{1F44D}|\u{1F44C}|✅|\u{1F4AF}|\u{1F64C}|✔/u;

export const LAUGHTER_EMOJI = /\u{1F602}|\u{1F923}|\u{1F605}|\u{1F62D}|\u{1F480}|\u{1F606}/u;

export const COMPLETION_EMOJI = /✅|\u{1F680}/u;

export const FINISHED_CUE =
  /\b(?:fixed|shipped|merged|deployed|done|sorted|live|landed|released|resolved|finished|just did|works now|working now|works again|working again|in prod|in production)\b|✅|\u{1F680}/u;

export const DOING_CUE =
  /(?:^|[,.!?;:]\s*)(?:(?:ok|okay|yep|yeah|sure|will do),?\s+)?on (?:it|this)\b|\b(?:i'm|im|i am) on (?:it|this)\b|\b(?:working on|pr up|pr is up|fixing|looking into|digging into|investigating|debugging|queueing|queuing|deploying|rolling (?:it |this |that )?out|rerunning|restarting|doing it now|doing that now|in progress)\b/;

export const ACKNOWLEDGING =
  /^(?:amazing|awesome|neat|sweet|legend|lovely|brilliant|nice one|well done|wow|yay|woo+|hero|excellent|fantastic|incredible|finally|let's go|lets go)\b/;

export const ACKNOWLEDGING_EMOJI =
  /\u{1F44D}|\u{1F44C}|✅|\u{1F4AF}|\u{1F64C}|✔|\u{1F389}|❤|\u{1F525}|\u{1F64F}|\u{1F44F}|\u{1F680}|\u{1F973}/u;
