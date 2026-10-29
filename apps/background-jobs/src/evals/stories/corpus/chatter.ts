export const CHATTER = [
  "brb, grabbing a coffee",
  "sorry, was stuck in another meeting",
  "is it just me or is the wifi really slow today",
  "happy friday everyone",
  "lol fair",
  "nice 🎉",
  "thanks!",
  "ha, classic",
  "anyone else hungry already?",
  "ok back now",
  "the kettle on the third floor is broken again",
  "sounds good 👍",
] as const;

export const REPLIES = [
  "can we pick {term} up after standup?",
  "I'll look at {artefact} after lunch",
  "any blockers on {term} I can help with?",
  "agree with {person} here, let's keep {term} simple",
  "@{person} can you take a look at {artefact} today?",
  "pushed an update to {artefact}, the {term} part still needs a second pair of eyes",
  "I think {term} is the risky bit, not {artefact}",
  "noted, I'll update {artefact} by {date}",
  "+1, and let's write down what we decided about {term}",
  "can someone link {artefact} in here so it's easy to find?",
  "{person} and I paired on {term} this morning, notes are in {artefact}",
  "do we have numbers on {term} yet or is that still a guess?",
] as const;

export const DM_OPENERS = [
  "hey, got a minute?",
  "quick one before you head out",
  "morning! two things",
  "thinking out loud here",
] as const;

export const DM_REPLIES = [
  "yeah, I've been thinking about {term} too, honestly not sure yet",
  "makes sense, let's talk it through properly on {date}",
  "I can draft something on {artefact} tonight and send it over",
  "ok, I trust your read on {term}, just keep me posted",
  "agreed, though I'd keep {person} in the loop before we move",
] as const;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
