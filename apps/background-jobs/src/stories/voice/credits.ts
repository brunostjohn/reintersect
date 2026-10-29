import type {
  DatedSpeakerEvidence,
  SpeakerCreditCheck,
  SpeakerCreditIssue,
  StoryEvidenceSpeaker,
} from "./types.ts";
import { Array, DateTime, RegExp as EffectRegExp, Option, pipe } from "effect";

export const STORY_SPEAKER_CREDIT_RULE =
  'A call or voice memo line names who spoke, and a guessed voice shows as a name followed by (probably). A sentence that credits a guessed voice says probably with the name, such as "probably Ana asked for Friday", and an unnamed voice such as Voice 2 is never credited by name.';

const PROBABLY = /(?<![\p{L}\p{N}])probably(?![\p{L}\p{N}])/iu;

const WORD_GAP = /\s+/u;

const MIN_NAME_CHARS = 2;

const namePattern = (name: string, flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${EffectRegExp.escape(name)}(?![\\p{L}\\p{N}])`, flags);

const nameForms = ({ name, credit }: StoryEvidenceSpeaker) =>
  credit === "unknown"
    ? [name]
    : Array.dedupe([name, ...Array.take(name.trim().split(WORD_GAP), 1)]);

const mentions = (text: string, speaker: StoryEvidenceSpeaker) =>
  Array.some(
    nameForms(speaker),
    (form) =>
      form.length >= MIN_NAME_CHARS &&
      namePattern(form, speaker.credit === "unknown" ? "iu" : "u").test(text),
  );

const samePerson = (left: StoryEvidenceSpeaker, right: StoryEvidenceSpeaker) =>
  (left.personId !== null && left.personId === right.personId) || left.name === right.name;

const citedSpeakers = ({ cites, evidence }: SpeakerCreditCheck) =>
  Array.flatMap(Array.dedupe(cites), (key) =>
    Array.map(
      Option.getOrElse(
        Option.flatMap(Option.fromNullable(evidence.get(key)), ({ speakers }) =>
          Option.fromNullable(speakers),
        ),
        () => Array.empty<StoryEvidenceSpeaker>(),
      ),
      (speaker): SpeakerCreditIssue => ({ key, speaker }),
    ),
  );

export const speakerCreditIssues = (check: SpeakerCreditCheck) => {
  const cited = citedSpeakers(check);
  const hedged = PROBABLY.test(check.text);
  const heldElsewhere = (speaker: StoryEvidenceSpeaker) =>
    Array.some(
      cited,
      (other) => other.speaker.credit === "named" && samePerson(other.speaker, speaker),
    );

  return pipe(
    cited,
    Array.filter(
      ({ speaker }) =>
        speaker.credit === "unknown" ||
        (speaker.credit === "probable" && !hedged && !heldElsewhere(speaker)),
    ),
    Array.filter(({ speaker }) => mentions(check.text, speaker)),
    Array.dedupeWith(
      (left, right) =>
        left.speaker.name === right.speaker.name && left.speaker.credit === right.speaker.credit,
    ),
  );
};

export const speakerCreditMessage = ({ key, speaker }: SpeakerCreditIssue) =>
  speaker.credit === "unknown"
    ? `credits ${speaker.name} from ${key}, a voice no one has named yet. Write someone instead, such as someone on the call or someone in the memo.`
    : `credits ${speaker.name} from ${key}, but that voice is only a guess. Write "probably ${speaker.name}" in this sentence.`;

export const evidenceChangedAt = ({ at, speakers }: DatedSpeakerEvidence) =>
  Array.reduce(
    Array.getSomes(Array.map(speakers ?? [], ({ labeledAt }) => labeledAt)),
    at,
    (latest, labeled) => DateTime.max(latest, labeled),
  );
