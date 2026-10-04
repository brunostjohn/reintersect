import { Array } from "effect";
import { casesFor, channel } from "#evals/chatImport/replyChains/cases/build";

const HARD = { hard: true };

const turns = casesFor("banterTurnsSubstantive", channel("general", "Hangout"));

const idk = casesFor("idkAnswer", channel("help", "Support"));

const self = casesFor("selfReplies", channel("dev", "Engineering"));

const foreign = casesFor("nonEnglish", channel("general", "Community"));

const long = casesFor("veryLong", channel("dev", "Engineering"));

const bare = casesFor("linksOrFilesOnly", channel("general", "Hangout"));

const attach = casesFor("threadAttachment", channel("releases", "Engineering"));

const RELEASE_LINES = [
  "The migration for the audit table needs a backfill first",
  "I can write the backfill script today",
  "How long will it run on production data?",
  "About 40 minutes on the staging copy",
  "Then we run it before the deploy window",
  "Does the API change need a version bump?",
  "Minor bump, nothing is removed",
  "Docs for the new endpoint are still missing",
  "I'll draft them and ask for review",
  "Should we feature flag the new export?",
  "Yes, flag it and enable for internal users first",
  "Load test results look fine up to 2x traffic",
];

const BANTER_LINES = ["lol", "same", "😂", "real", "true", "W", "💀", "haha"];

const longChain = (lines: ReadonlyArray<string>, count: number) =>
  Array.makeBy(count, (index) => [index % 4, lines[index % lines.length] ?? "ok"] as const);

export const HARD_CASES = [
  turns(
    "turns-01",
    true,
    [
      [0, "lol the build is red again"],
      [1, "classic friday"],
      [2, "Actually it's the flaky payments test, it times out when the sandbox is slow"],
      [1, "Should we raise the timeout or mock the sandbox?"],
      [2, "Mock it, the sandbox is down a lot this month"],
    ],
    HARD,
  ),
  turns(
    "turns-02",
    true,
    [
      [0, "who else is playing the new expansion 😂"],
      [1, "me, way too much"],
      [0, "Real question though, is the crafting worth levelling before the raid?"],
      [1, "Yes, the raid gear needs level 50 crafting to repair"],
    ],
    HARD,
  ),
  turns(
    "turns-03",
    true,
    [
      [0, "coffee machine is broken again ☕💀"],
      [1, "rip"],
      [
        2,
        "I emailed facilities, a technician comes Thursday, use the kitchen on floor 3 until then",
      ],
    ],
    HARD,
  ),
  turns(
    "turns-04",
    true,
    [
      [0, "haha my laptop just died mid demo"],
      [1, "oof"],
      [0, "Seriously though, can IT order replacement chargers? Three of us have broken ones"],
      [2, "Yes, file a ticket with the asset tag and they ship next day"],
    ],
    HARD,
  ),
  idk(
    "idk-01",
    false,
    [
      [0, "Does anyone know if the API supports webhooks?"],
      [1, "idk"],
      [2, "no idea sorry"],
    ],
    HARD,
  ),
  idk(
    "idk-02",
    false,
    [
      [0, "When is the next patch coming out?"],
      [1, "no clue"],
      [0, "ok"],
    ],
    HARD,
  ),
  idk(
    "idk-03",
    true,
    [
      [0, "Is there a dark theme for the forum?"],
      [1, "idk"],
      [2, "There is, it's under profile, then preferences, then theme"],
    ],
    HARD,
  ),
  idk(
    "idk-04",
    true,
    [
      [0, "Can I transfer my licence to a new computer?"],
      [1, "not sure"],
      [
        2,
        "Yes, deactivate it on the old one in account settings first, then sign in on the new one",
      ],
      [0, "Done, thanks"],
    ],
    HARD,
  ),
  self(
    "self-01",
    true,
    [
      [0, "Deploy to production is failing at the health check step"],
      [0, "Update: the health check hits /status which now requires auth"],
      [0, "Fixed by moving the health check to /healthz, deploy is green"],
    ],
    HARD,
  ),
  self(
    "self-02",
    true,
    [
      [0, "Note for whoever picks up the search work: the index rebuild takes 3 hours"],
      [0, "Also the synonyms file lives in config/search, not in the repo root"],
    ],
    HARD,
  ),
  self(
    "self-03",
    false,
    [
      [0, "lol"],
      [0, "nvm"],
    ],
    HARD,
  ),
  foreign(
    "intl-01",
    true,
    [
      [0, "¿Alguien sabe cómo cambiar el idioma de la aplicación?"],
      [1, "En Ajustes, luego Idioma, y reinicias la app"],
      [0, "Funcionó, gracias"],
    ],
    HARD,
  ),
  foreign(
    "intl-02",
    true,
    [
      [0, "Wann ist das nächste Community-Treffen?"],
      [1, "Am Samstag um 18 Uhr, der Link steht im Kalender"],
      [2, "Ich kann diesmal die Präsentation machen"],
    ],
    HARD,
  ),
  foreign(
    "intl-03",
    true,
    [
      [0, "Quelqu'un a une solution pour l'erreur de connexion au serveur ?"],
      [1, "Vide le cache du launcher, ça a réglé le problème pour moi"],
      [0, "Merci, ça marche maintenant"],
    ],
    HARD,
  ),
  foreign(
    "intl-04",
    false,
    [
      [0, "kkkkkkk"],
      [1, "kkkk muito bom"],
      [2, "😂😂"],
    ],
    HARD,
  ),
  long("long-01", true, longChain(RELEASE_LINES, 42), HARD),
  long("long-02", true, longChain([...Array.reverse(RELEASE_LINES)], 36), HARD),
  long("long-03", false, longChain(BANTER_LINES, 40), {
    ...HARD,
    channel: channel("general", "Hangout"),
  }),
  bare(
    "bare-01",
    false,
    [
      [0, "https://example.com/video"],
      [1, "https://example.com/another-video"],
      [2, "https://example.com/third-video"],
    ],
    HARD,
  ),
  bare(
    "bare-02",
    false,
    [
      [0, "", 0, 1],
      [1, "nice"],
      [0, "", 1, 1],
    ],
    HARD,
  ),
  bare(
    "bare-03",
    true,
    [
      [0, "this error? [screenshot]", 0, 1],
      [1, "Yes, that's the certificate bug, it's fixed in 2.3.1, update and it goes away"],
      [0, "Updated, gone"],
    ],
    HARD,
  ),
  attach(
    "attach-01",
    true,
    [
      [1, "I can take the changelog"],
      [0, "Great, I'll do the upgrade notes"],
    ],
    { ...HARD, starter: [0, "Release 2.0 checklist: changelog, upgrade notes, announcement"] },
  ),
  attach("attach-02", true, [[1, "The second step fails for me with a permissions error"]], {
    ...HARD,
    starter: [0, "How to install the plugin: download, unzip, run setup"],
  }),
  attach(
    "attach-03",
    true,
    [
      [1, "Saturday works better for me than Sunday"],
      [2, "Same, Saturday please"],
    ],
    { ...HARD, starter: [0, "Picking a date for the community cleanup day"] },
  ),
  attach("attach-04", false, [[1, "lol"]], { ...HARD, starter: [0, "Weekly design review notes"] }),
  attach(
    "attach-05",
    false,
    [
      [1, "anyone watching the game tonight"],
      [2, "yes 🏀"],
    ],
    { ...HARD, starter: [0, "Database upgrade plan for Sunday"] },
  ),
];
