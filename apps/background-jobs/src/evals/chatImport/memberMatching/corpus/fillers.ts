import type { MatchingCase } from "#evals/chatImport/memberMatching/types";
import { Array, Hash } from "effect";
import { seededShuffle } from "#evals/chatImport/memberMatching/corpus/build";

export const CORPUS_SEED = 20_261_004;

const DISCORD_FILLERS_PER_CASE = 6;

const SLACK_FILLERS_PER_CASE = 4;

const DISCORD_FILLERS: ReadonlyArray<readonly [displayName: string, username: string]> = [
  ["nightowl", "nightowl_"],
  ["Pixel Panda", "pixelpanda"],
  ["frostbyte", "frostbyte.exe"],
  ["𝕲𝖑𝖎𝖙𝖈𝖍", "glitchmode"],
  ["Toast", "toastmaster3000"],
  ["lunar moth 🌙", "lunarmoth"],
  ["BlueShell", "blue.shell"],
  ["kaizen", "kaizen_"],
  ["wobble", "wobblyjelly"],
  ["ham sandwich", "hamsandwich"],
  ["ꜱᴛᴀʀʟɪɢʜᴛ", "starlight.x"],
  ["🔥 blaze 🔥", "blaze_it_up"],
  ["[GG] Kestrel", "kestrel"],
  ["Sir Reginald III", "sir_reggie"],
  ["moss", "mossy.rock"],
  ["Quokka", "happyquokka"],
  ["ｖａｐｏｒ", "vaporwave"],
  ["Professor Oak", "prof.oak"],
  ["noodle | AFK", "noodle"],
  ["Tidal", "tidalwave_"],
  ["xX_Reaper_Xx", "reaper_xx"],
  ["Cinnamon", "cinnamonroll"],
  ["Bean", "just.a.bean"],
  ["catgirl enjoyer", "meowmeow"],
  ["Velvet", "velvet.thunder"],
  ["Gremlin", "gremlin_hours"],
  ["Orbit", "orbit_"],
  ["Pip", "pipsqueak"],
  ["Waffles", "waffles4ever"],
  ["Static", "staticnoise"],
  ["Fern 🌿", "fern.and.moss"],
  ["Captain Crunch", "capncrunch"],
  ["Juniper", "juniper.berry"],
  ["Byte", "bytesized"],
  ["Mochi", "mochimochi"],
  ["Thunder", "thunderclap"],
  ["Echo", "echo.chamber"],
  ["Sprocket", "sprocket_"],
  ["Nimbus", "nimbus.cloud"],
  ["Zephyr", "zephyr_wind"],
];

const SLACK_FILLERS: ReadonlyArray<
  readonly [displayName: string, realName: string, emailLocalPart: string]
> = [
  ["Priya N", "Priya Natarajan", "priya.natarajan"],
  ["tomasz", "Tomasz Kowalczyk", "tomasz.k"],
  ["Femi", "Femi Adeyemi", "femi"],
  ["Bram", "Bram de Vries", "bram.devries"],
  ["Keiko", "Keiko Yamamoto", "keiko.y"],
  ["Olu", "Oluwaseun Bello", "obello"],
  ["Freya", "Freya Lindqvist", "freya.l"],
  ["Arjun", "Arjun Mehta", "arjun.mehta"],
  ["Siobhan", "Siobhan Kelly", "skelly"],
  ["Mateus", "Mateus Costa", "mateus.costa"],
  ["Agnieszka", "Agnieszka Wójcik", "a.wojcik"],
  ["Henrik", "Henrik Dahl", "henrik.dahl"],
];

const discordFillers = (matchingCase: MatchingCase) =>
  Array.map(
    Array.take(
      seededShuffle(DISCORD_FILLERS, [CORPUS_SEED, Hash.string(matchingCase.id)]),
      DISCORD_FILLERS_PER_CASE,
    ),
    ([displayName, username], index) => ({
      personId: `f${index + 1}`,
      displayName,
      realName: "",
      username,
      emailLocalPart: null,
    }),
  );

const slackFillers = (matchingCase: MatchingCase) =>
  Array.map(
    Array.take(
      seededShuffle(SLACK_FILLERS, [CORPUS_SEED, Hash.string(matchingCase.id)]),
      SLACK_FILLERS_PER_CASE,
    ),
    ([displayName, realName, emailLocalPart], index) => ({
      personId: `f${index + 1}`,
      displayName,
      realName,
      username: null,
      emailLocalPart,
    }),
  );

export const withFillers = (matchingCase: MatchingCase) =>
  ({
    ...matchingCase,
    people: [
      ...matchingCase.people,
      ...(matchingCase.provider === "discord"
        ? discordFillers(matchingCase)
        : slackFillers(matchingCase)),
    ],
  }) satisfies MatchingCase;
