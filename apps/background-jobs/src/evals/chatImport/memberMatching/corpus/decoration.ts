import { discordCase } from "#evals/chatImport/memberMatching/corpus/build";

export const DECORATION_CASES = [
  discordCase({
    id: "decoration-script",
    categories: ["font-script", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Jonas Becker", "jonas"],
    ],
    people: [
      ["u1", "𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃", "mayaxo"],
      ["u2", "Jonah", "jonahplays"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-fraktur",
    categories: ["font-fraktur", "first-name-only", "nickname-legal"],
    members: [
      ["m1", "Aisha Rahman", "aisha.r"],
      ["m2", "Daniel Kim", "dkim"],
    ],
    people: [
      ["u1", "𝔄𝔦𝔰𝔥𝔞", "aisha_rahman"],
      ["u2", "𝔇𝔞𝔫", "danthemanx"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-double-struck",
    categories: ["font-double-struck", "first-name-only"],
    members: [
      ["m1", "Lena Fischer", "lena"],
      ["m2", "Omar Haddad", "omar.haddad"],
    ],
    people: [
      ["u1", "𝕃𝕖𝕟𝕒 𝔽𝕚𝕤𝕔𝕙𝕖𝕣", "lenaf"],
      ["u2", "𝕆𝕞𝕒𝕣", "omarrr"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-bold-global-name",
    categories: ["font-bold", "server-nickname", "first-name-only"],
    members: [
      ["m1", "Lucas Silva", "lucas.silva"],
      ["m2", "Hannah Schmidt", "hannah.schmidt"],
    ],
    people: [
      ["u1", "𝐋𝐮𝐜𝐚𝐬", "lsilva", "Lucas Silva"],
      ["u2", "𝐇𝐚𝐧𝐧𝐚𝐡 💫", "hannahbanana"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-fullwidth",
    categories: ["fullwidth", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Thomas Wright", "tom"],
      ["m2", "Priya Raman", "priya.raman"],
    ],
    people: [
      ["u1", "ｔｏｍ ｗｒｉｇｈｔ", "tomwright_"],
      ["u2", "Ｐｒｉｙａ", "priyaaa"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-circled",
    categories: ["enclosed", "handle-evidence"],
    members: [
      ["m1", "Sofia Rossi", "sofia.rossi"],
      ["m2", "Lucas Silva", "lucas"],
    ],
    people: [
      ["u1", "Ⓢⓞⓕⓘⓐ Ⓡⓞⓢⓢⓘ", "sofiar"],
      ["u2", "Ⓛⓤⓒⓐⓢ", "lucas.silva"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "decoration-negative-squared",
    categories: ["enclosed", "first-name-only"],
    members: [
      ["m1", "Noah Williams", "noah.w"],
      ["m2", "Zara Ahmed", "zara"],
    ],
    people: [
      ["u1", "🅽🅾🅰🅷 🆆🅸🅻🅻🅸🅰🅼🆂", "noahw"],
      ["u2", "🆉🅰🆁🅰", "zzzara"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-negative-circled",
    categories: ["enclosed", "handle-evidence"],
    members: [["m1", "Felix Wagner", "felix.wagner"]],
    people: [["u1", "🅕🅔🅛🅘🅧", "fwagner"]],
    gold: { m1: "u1" },
  }),
  discordCase({
    id: "decoration-regional-and-squared",
    categories: ["squared", "invisible", "first-name-only"],
    members: [
      ["m1", "Ravi Patel", "ravi.patel"],
      ["m2", "Ingrid Holm", "ingrid.holm"],
    ],
    people: [
      ["u1", "🇷\u200B🇦\u200B🇻\u200B🇮", "ravipatel"],
      ["u2", "🄸🄽🄶🅁🄸🄳", "frostgiant"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-small-caps",
    categories: ["small-caps", "nickname-legal", "leetspeak", "first-name-only"],
    members: [
      ["m1", "Katherine Nguyen", "katherine.nguyen"],
      ["m2", "Elias Berg", "elias"],
    ],
    people: [
      ["u1", "ᴋᴀᴛɪᴇ ɴɢᴜʏᴇɴ", "katien"],
      ["u2", "ᴇʟɪᴀꜱ", "eli4s_"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-zalgo",
    categories: ["zalgo", "spaced-letters", "first-name-only"],
    members: [
      ["m1", "Jonas Becker", "jonas.becker"],
      ["m2", "Maya Ortiz", "maya.ortiz"],
    ],
    people: [
      ["u1", "J̷̢̛o̴̧͝n̶̛͓a̸̗͌s̶̱̈́ B̴̢̛e̵̡͝c̶̗̕k̵̲͝e̷̢͠r̴̢̛", "jbecker"],
      ["u2", "M̸̡͝a̷̧͝y̵̢͠a̶̡͝", "m.a.y.a"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-emoji",
    categories: ["emoji", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Elizabeth Turner", "liz.turner"],
      ["m2", "Samantha Lee", "sam.lee"],
    ],
    people: [
      ["u1", "🌸 liz turner 🌸", "lizzie.t"],
      ["u2", "🎮 Sam 🎮", "samthegamer"],
      ["u3", "✨Sammy✨", "sammyyy"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-emoji-sequences",
    categories: ["emoji", "invisible", "nickname-legal", "accents"],
    members: [
      ["m1", "Christopher Diaz", "chris.diaz"],
      ["m2", "Joshua Reed", "josh"],
    ],
    people: [
      ["u1", "👨\u200D💻 Chris Díaz 🇲🇽", "cdiaz"],
      ["u2", "🏳️\u200D🌈 josh", "joshua_reed"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "decoration-clan-tags",
    categories: ["clan-tag", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Daniel Kim", "daniel.kim"],
      ["m2", "Andrew Scott", "andrew"],
    ],
    people: [
      ["u1", "[TTV] Daniel Kim", "dankim_tv"],
      ["u2", "[FaZe] Andy", "andyfaze"],
      ["u3", "「MOD」Andrew Scott", "a.scott"],
    ],
    gold: { m1: "u1", m2: "u3" },
  }),
  discordCase({
    id: "decoration-status",
    categories: ["status-tag", "pronouns", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Benjamin Hall", "ben.hall"],
    ],
    people: [
      ["u1", "maya | AFK", "mayaortiz"],
      ["u2", "ben ✦ he/him", "benji"],
      ["u3", "Ben Hall • back monday", "bhall"],
    ],
    gold: { m1: "u1", m2: "u3" },
  }),
  discordCase({
    id: "decoration-pronouns",
    categories: ["pronouns", "server-nickname", "first-name-only"],
    members: [
      ["m1", "Jessica Park", "jess.park"],
      ["m2", "Patrick Doyle", "pdoyle"],
    ],
    people: [
      ["u1", "Jess ✦ she/her", "jesspark", "Jessica Park"],
      ["u2", "pat (they/them)", "patpat"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-leetspeak",
    categories: ["leetspeak", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Stephen Clarke", "stephen.clarke"],
    ],
    people: [
      ["u1", "m4y4_0rt1z", "m4y4_0rt1z"],
      ["u2", "$t3v3", "st3v3_"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-leetspeak-symbols",
    categories: ["leetspeak", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Anthony Russo", "tony.russo"],
      ["m2", "Nicholas Grant", "nick.grant"],
    ],
    people: [
      ["u1", "T0ny Ru$$o", "t0nyru55o"],
      ["u2", "n1ck", "n1ck_the_sl1ck"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-xx-wrapper",
    categories: ["xx-wrapper", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Matthew Ross", "matt.ross"],
      ["m2", "James O'Connor", "james.oconnor"],
    ],
    people: [
      ["u1", "xX_MattRoss_Xx", "xx_mattross_xx"],
      ["u2", "xXJimmyXx", "jimmy_x"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-cyrillic-homoglyphs",
    categories: ["homoglyph", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Michael Brown", "michael.brown"],
    ],
    people: [
      ["u1", "Mаya Оrtiz", "mayao"],
      ["u2", "Міchаеl", "shadowmike"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-greek-homoglyphs",
    categories: ["homoglyph", "first-name-only"],
    members: [
      ["m1", "Hannah Schmidt", "hannah.schmidt"],
      ["m2", "Lucas Silva", "lucas.silva"],
    ],
    people: [
      ["u1", "Ηannah Ѕchmidt", "hschmidt"],
      ["u2", "Lυcas", "lucasgg"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-invisible",
    categories: ["invisible", "handle-evidence"],
    members: [
      ["m1", "Noah Williams", "noah.williams"],
      ["m2", "Zara Ahmed", "zara.ahmed"],
    ],
    people: [
      ["u1", "No\u200Bah Wil\u200Dliams", "noah.w"],
      ["u2", "\u3164", "zara.ahmed"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "decoration-right-to-left",
    categories: ["rtl-override", "invisible", "handle-evidence"],
    members: [
      ["m1", "Omar Haddad", "omar.haddad"],
      ["m2", "Aisha Rahman", "aisha.rahman"],
    ],
    people: [
      ["u1", "\u200FOmar Haddad\u200E", "ohaddad"],
      ["u2", "\u202Enamhar ahsia", "aishar"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "decoration-ornaments",
    categories: ["font-script", "server-nickname", "handle-evidence"],
    members: [
      ["m1", "Alexander Petrov", "alex.petrov"],
      ["m2", "Wei Chen", "wei.chen"],
    ],
    people: [
      ["u1", "꧁༺ 𝓐𝓵𝓮𝔁 ༻꧂", "apetrov", "Alex Petrov"],
      ["u2", "꧁Wei꧂", "wei_chen_"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "decoration-small-caps-separators",
    categories: ["small-caps", "status-tag"],
    members: [
      ["m1", "Ingrid Holm", "ingrid.holm"],
      ["m2", "Ravi Patel", "ravi.patel"],
    ],
    people: [
      ["u1", "ꜱᴛᴀʀ ✧ ɪɴɢʀɪᴅ ✧ ʜᴏʟᴍ", "starling"],
      ["u2", "Ravioli", "ravioli_fan"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-bold-fraktur-tags",
    categories: ["font-fraktur", "font-double-struck", "clan-tag", "handle-evidence"],
    members: [
      ["m1", "Omar Haddad", "omar.h"],
      ["m2", "Zara Ahmed", "zara.ahmed"],
    ],
    people: [
      ["u1", "[OG] 𝕺𝖒𝖆𝖗", "omarh"],
      ["u2", "ℤ𝕒𝕣𝕒", "zahmed"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "decoration-shouting",
    categories: ["emoji", "spaced-letters", "leetspeak", "first-name-only"],
    members: [
      ["m1", "Lena Fischer", "lena.fischer"],
      ["m2", "Ravi Patel", "ravi.p"],
    ],
    people: [
      ["u1", "LENA!!! 💀💀", "lenafischer"],
      ["u2", "R A V I", "r4v1"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-discriminator",
    categories: ["discriminator", "first-name-only", "handle-evidence"],
    members: [
      ["m1", "Jonas Becker", "jonas.becker"],
      ["m2", "Aisha Rahman", "aisha.rahman"],
    ],
    people: [
      ["u1", "jonas#4821", "jonas.becker"],
      ["u2", "aisha#0001", "aisha_"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-spaced-fullwidth",
    categories: ["fullwidth", "spaced-letters", "first-name-only"],
    members: [
      ["m1", "Sofia Rossi", "sofia.rossi"],
      ["m2", "Noah Williams", "noah.williams"],
    ],
    people: [
      ["u1", "ｓ ｏ ｆ ｉ ａ", "sofia_r"],
      ["u2", "n o a h", "noah_is_here"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "decoration-homoglyph-impostor",
    categories: ["homoglyph", "impostor", "one-member-many-people"],
    members: [["m1", "Michael Brown", "michael.brown"]],
    people: [
      ["u1", "Michael Brown", "michaelbrown"],
      ["u2", "Міchael Вrоwn", "m1ch43l_br0wn_real"],
    ],
    gold: { m1: null },
  }),
  discordCase({
    id: "decoration-zalgo-decoy",
    categories: ["zalgo", "decoy-username", "nickname-legal", "accents"],
    members: [
      ["m1", "Thomas Wright", "thomas.wright"],
      ["m2", "Tomás Ruiz", "tomas.ruiz"],
    ],
    people: [["u1", "T̸̛o̷m̶", "truiz"]],
    gold: { m1: null, m2: "u1" },
  }),
];
