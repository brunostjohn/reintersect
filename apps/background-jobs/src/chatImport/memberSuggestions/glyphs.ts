import { Array, HashMap, HashSet, Option } from "effect";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz";

const NEGATIVE_CIRCLED_A = 0x1_f1_50;

const NEGATIVE_SQUARED_A = 0x1_f1_70;

const REGIONAL_INDICATOR_A = 0x1_f1_e6;

const enclosedLetters = Array.flatMap(
  [NEGATIVE_CIRCLED_A, NEGATIVE_SQUARED_A, REGIONAL_INDICATOR_A],
  (start) =>
    Array.makeBy(
      ALPHABET.length,
      (index) => [globalThis.String.fromCodePoint(start + index), ALPHABET.charAt(index)] as const,
    ),
);

const pairs = (table: string) =>
  Array.filterMap(table.split(" "), (pair) =>
    Option.map(
      Array.head(Array.fromIterable(pair)),
      (glyph) => [glyph, pair.slice(glyph.length)] as const,
    ),
  );

export const DECORATION_GLYPHS = HashMap.fromIterable([
  ...enclosedLetters,
  ...pairs("ᴀa ʙb ᴄc ᴅd ᴇe ꜰf ɢg ʜh ɪi ᴊj ᴋk ʟl ᴍm ɴn ᴏo ᴘp ǫq ʀr ꜱs ᴛt ᴜu ᴠv ᴡw ʏy ᴢz"),
  ...pairs("łl Łl øo Øo đd Đd ħh ŧt ßss æae Æae œoe Œoe ðd þth ıi ɑa ɡg ʋv ɛe ɩi"),
]);

export const CONFUSABLES = HashMap.fromIterable(
  pairs(
    "АA ВB ЕE ЅS ІI ЈJ КK МM НH ОO РP СC ТT УY ХX ҮY ҺH ԚQ ԜW Ӏl аa вb еe ѕs іi јj кk мm нh оo рp сc тt уy хx үy һh ԁd ԛq ԝw ӏl ьb ΑA ΒB ΕE ΖZ ΗH ΙI ΚK ΜM ΝN ΟO ΡP ΤT ΥY ΧX αa βb εe ιi κk νv οo ρp τt υu χx γy ωw ηn",
  ),
);

export const CYRILLIC_LETTERS = HashMap.fromIterable(
  pairs(
    "аa бb вv гg дd еe ёe жzh зz иi йi кk лl мm нn оo пp рr сs тt уu фf хkh цts чch шsh щshch ъ ыy ь эe юyu яya іi їi єye ґg",
  ),
);

export const GREEK_DIGRAPHS: ReadonlyArray<readonly [string, string]> = [
  ["ου", "ou"],
  ["αι", "ai"],
  ["ει", "i"],
  ["οι", "i"],
  ["μπ", "b"],
  ["ντ", "d"],
  ["γγ", "ng"],
  ["γκ", "g"],
];

export const GREEK_LETTERS = HashMap.fromIterable(
  pairs("αa βv γg δd εe ζz ηi θth ιi κk λl μm νn ξx οo πp ρr σs ςs τt υy φf χch ψps ωo"),
);

export const LEET_DIGITS = HashMap.fromIterable(pairs("0o 3e 4a 5s 7t @a $s"));

export const ONE_READINGS = ["i", "l"] as const;

export const IDENTITY_TAGS = HashSet.make(
  "afk",
  "admin",
  "alt",
  "any",
  "away",
  "bot",
  "brb",
  "dev",
  "he",
  "her",
  "hers",
  "him",
  "his",
  "irl",
  "it",
  "its",
  "live",
  "mod",
  "mods",
  "offline",
  "official",
  "og",
  "online",
  "owner",
  "pronouns",
  "real",
  "she",
  "staff",
  "the",
  "them",
  "they",
  "tiktok",
  "ttv",
  "twitch",
  "vip",
  "xe",
  "xem",
  "yt",
);
