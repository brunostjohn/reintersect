import { discordCase } from "#evals/chatImport/memberMatching/corpus/build";

export const IDENTITY_CASES = [
  discordCase({
    id: "identity-server-nickname",
    categories: ["server-nickname", "initials-year", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Thomas Wright", "thomas.wright"],
    ],
    people: [
      ["u1", "Mo", "mo_1993", "Maya Ortiz"],
      ["u2", "Tom", "tommygun", "Tommy"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-initials-and-years",
    categories: ["initials-year", "handle-evidence"],
    members: [
      ["m1", "Jonas Becker", "jonas.becker"],
      ["m2", "Daniel Kim", "dan.kim"],
    ],
    people: [
      ["u1", "jb", "jb_1988"],
      ["u2", "Jonas", "jonas_b_1990"],
      ["u3", "dk", "dk2001"],
    ],
    gold: { m1: "u2", m2: null },
  }),
  discordCase({
    id: "identity-decoy-username",
    categories: ["decoy-username", "nickname-legal"],
    members: [
      ["m1", "Maya Ortiz", "mortiz"],
      ["m2", "Michael Brown", "mbrown"],
    ],
    people: [
      ["u1", "Maya", "mbrown"],
      ["u2", "Mike", "mikeb_"],
    ],
    gold: { m1: null, m2: "u2" },
  }),
  discordCase({
    id: "identity-decoy-full-name",
    categories: ["decoy-username", "impostor"],
    members: [
      ["m1", "Daniel Kim", "dkim"],
      ["m2", "David Cohen", "david.cohen"],
    ],
    people: [["u1", "David Cohen", "dkim"]],
    gold: { m1: null, m2: null },
  }),
  discordCase({
    id: "identity-reversed-order",
    categories: ["reversed-order"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Wei Chen", "chen.wei"],
    ],
    people: [
      ["u1", "Ortiz Maya", "ortizm"],
      ["u2", "Chen Wei", "chenwei"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "identity-nickname-and-near-name",
    categories: ["nickname-legal", "first-name-only"],
    members: [
      ["m1", "Michael Brown", "michael.brown"],
      ["m2", "Elizabeth Turner", "eturner"],
    ],
    people: [
      ["u1", "Mike Brown", "mikeyb"],
      ["u2", "Beth T", "bethany_t"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-nicknames-two-ways",
    categories: ["nickname-legal", "first-name-only", "handle-evidence"],
    members: [
      ["m1", "William Foster", "will.foster"],
      ["m2", "Robert Hayes", "rob.hayes"],
    ],
    people: [
      ["u1", "Bill Foster", "billf"],
      ["u2", "Bob", "bobby_tables"],
      ["u3", "Robbie H", "robbie.hayes"],
    ],
    gold: { m1: "u1", m2: "u3" },
  }),
  discordCase({
    id: "identity-shared-nickname",
    categories: ["nickname-legal", "first-name-only", "two-members-one-person"],
    members: [
      ["m1", "Alexandra Novak", "alexandra.novak"],
      ["m2", "Alexander Petrov", "apetrov"],
    ],
    people: [
      ["u1", "Sasha Novak", "sashan"],
      ["u2", "Alex", "alexxx"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-single-word-names",
    categories: ["single-word", "handle-evidence", "one-member-many-people"],
    members: [
      ["m1", "Priyanka", "priyanka"],
      ["m2", "Kai", "kai.morgan"],
    ],
    people: [
      ["u1", "priyanka", "priyanka"],
      ["u2", "Kai", "kaimorgan"],
      ["u3", "kai", "kai_lol"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "identity-single-word-without-evidence",
    categories: ["single-word", "first-name-only"],
    members: [
      ["m1", "Bashir", "bashir"],
      ["m2", "Tariq", "tariq.n"],
    ],
    people: [
      ["u1", "Bashir", "bashir_"],
      ["u2", "Tariq", "tariq_gaming"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-cyrillic",
    categories: ["cyrillic", "first-name-only"],
    members: [
      ["m1", "Dmitry Volkov", "dmitry.volkov"],
      ["m2", "Elena Sokolova", "elena.s"],
    ],
    people: [
      ["u1", "Дмитрий Волков", "dvolkov"],
      ["u2", "Лена", "lenochka"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-cyrillic-nickname",
    categories: ["cyrillic", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Alexander Petrov", "alexander.petrov"],
      ["m2", "Maya Ortiz", "maya.ortiz"],
    ],
    people: [
      ["u1", "Александр Петров", "sasha_p"],
      ["u2", "Мая", "mayka"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-greek",
    categories: ["greek", "first-name-only"],
    members: [
      ["m1", "Giorgos Papadopoulos", "giorgos.p"],
      ["m2", "Nikos Pappas", "nikos"],
    ],
    people: [
      ["u1", "Γιώργος Παπαδόπουλος", "gpapa"],
      ["u2", "Νίκος", "nikosgr"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-cjk",
    categories: ["cjk", "handle-evidence"],
    members: [
      ["m1", "Yu Tanaka", "yu.tanaka"],
      ["m2", "Wei Chen", "wei.chen"],
    ],
    people: [
      ["u1", "田中優", "skyline_99"],
      ["u2", "陈伟", "weichen"],
    ],
    gold: { m1: null, m2: "u2" },
  }),
  discordCase({
    id: "identity-cjk-with-given-name",
    categories: ["cjk", "first-name-only", "server-nickname"],
    members: [["m1", "Haruka Sato", "haruka.sato"]],
    people: [["u1", "佐藤はるか", "haru", "Haruka"]],
    gold: { m1: null },
  }),
  discordCase({
    id: "identity-joke-handles",
    categories: ["joke-handle", "xx-wrapper"],
    members: [
      ["m1", "Drake Thompson", "drake.t"],
      ["m2", "Hunter Wells", "hunter.wells"],
    ],
    people: [
      ["u1", "xXdragonslayerXx", "dragonslayer"],
      ["u2", "the real slim shady", "slimshady"],
      ["u3", "certified lover boy", "clb_4ever"],
      ["u4", "xXdragonhunterXx", "dragonhunter"],
    ],
    gold: { m1: null, m2: null },
  }),
  discordCase({
    id: "identity-joke-handles-sharing-a-name",
    categories: ["joke-handle", "first-name-only"],
    members: [
      ["m1", "Hunter Wells", "hunter.wells"],
      ["m2", "Grace Liu", "grace.liu"],
    ],
    people: [
      ["u1", "Hunter", "monsterhunter_"],
      ["u2", "Amazing Grace", "amazinggrace"],
    ],
    gold: { m1: null, m2: null },
  }),
  discordCase({
    id: "identity-role-nickname",
    categories: ["server-nickname", "nickname-legal"],
    members: [
      ["m1", "Benjamin Hall", "benjamin.hall"],
      ["m2", "Sofia Rossi", "sofia.rossi"],
    ],
    people: [
      ["u1", "Benevolent Overlord", "benhall_", "Ben Hall"],
      ["u2", "sofa", "sofa_king"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-plain",
    categories: ["plain"],
    members: [
      ["m1", "Lucas Silva", "lucas.silva"],
      ["m2", "Hannah Schmidt", "hannah"],
    ],
    people: [
      ["u1", "Lucas Silva", "lucassilva"],
      ["u2", "Hannah S.", "hannah.s"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "identity-role-with-global-name",
    categories: ["server-nickname", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Katherine Nguyen", "katherine.nguyen"],
      ["m2", "Joseph Martin", "joe.martin"],
    ],
    people: [
      ["u1", "Moderator", "kat.nguyen", "Kat"],
      ["u2", "Joey", "joeyjoejoe"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-apostrophes-and-hyphens",
    categories: ["accents", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "James O'Connor", "james.oconnor"],
      ["m2", "Anne-Marie Dubois", "annemarie.dubois"],
    ],
    people: [
      ["u1", "Jim OConnor", "jimoc"],
      ["u2", "Anne Marie", "annemarie_"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  discordCase({
    id: "identity-accents",
    categories: ["accents", "handle-evidence"],
    members: [
      ["m1", "José Álvarez", "jose.alvarez"],
      ["m2", "Zoë Müller", "zoe.muller"],
    ],
    people: [
      ["u1", "Jose Alvarez", "jalvarez"],
      ["u2", "Zoe M", "zoemueller"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
  discordCase({
    id: "identity-cyrillic-look-alike",
    categories: ["homoglyph", "cyrillic", "first-name-only"],
    members: [["m1", "Maya Ortiz", "maya.ortiz"]],
    people: [["u1", "Мауа", "mayo_zz"]],
    gold: { m1: null },
  }),
  discordCase({
    id: "identity-handle-is-email",
    categories: ["handle-evidence", "joke-handle"],
    members: [
      ["m1", "Daniel Kim", "daniel.kim"],
      ["m2", "Grace Liu", "gliu"],
    ],
    people: [
      ["u1", "potato", "daniel.kim"],
      ["u2", "Grace", "gliu"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
];
