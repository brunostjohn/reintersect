import { discordCase, slackCase } from "#evals/chatImport/memberMatching/corpus/build";

export const AMBIGUITY_CASES = [
  discordCase({
    id: "ambiguity-two-mayas-one-person",
    categories: ["two-members-one-person", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya.ortiz"],
      ["m2", "Maya Chen", "maya.chen"],
    ],
    people: [["u1", "Maya", "maya_"]],
    gold: { m1: null, m2: null },
  }),
  discordCase({
    id: "ambiguity-two-daniels-one-script-name",
    categories: ["two-members-one-person", "font-script", "first-name-only"],
    members: [
      ["m1", "Daniel Kim", "daniel.kim"],
      ["m2", "Daniel Ross", "daniel.ross"],
    ],
    people: [["u1", "𝓓𝓪𝓷𝓲𝓮𝓵", "danielll"]],
    gold: { m1: null, m2: null },
  }),
  discordCase({
    id: "ambiguity-two-mayas-one-with-evidence",
    categories: ["two-members-one-person", "handle-evidence", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "mortiz"],
      ["m2", "Maya Chen", "mchen"],
    ],
    people: [
      ["u1", "Maya", "mayachen"],
      ["u2", "maya ✿", "mayaa"],
    ],
    gold: { m1: null, m2: "u1" },
  }),
  discordCase({
    id: "ambiguity-three-mayas",
    categories: ["one-member-many-people", "first-name-only"],
    members: [["m1", "Maya Ortiz", "maya.ortiz"]],
    people: [
      ["u1", "Maya", "maya.xo"],
      ["u2", "maya!!", "mayamaya"],
      ["u3", "MAYA", "maya2000"],
    ],
    gold: { m1: null },
  }),
  discordCase({
    id: "ambiguity-three-mayas-one-with-initial",
    categories: ["one-member-many-people", "font-script", "handle-evidence"],
    members: [["m1", "Maya Ortiz", "maya.ortiz"]],
    people: [
      ["u1", "Maya", "maya_o"],
      ["u2", "maya", "mayabee"],
      ["u3", "𝓶𝓪𝔂𝓪", "maya_moon"],
    ],
    gold: { m1: "u1" },
  }),
  discordCase({
    id: "ambiguity-impostor-display-name",
    categories: ["impostor", "decoy-username", "nickname-legal"],
    members: [
      ["m1", "Jessica Park", "jessica.park"],
      ["m2", "Jordan Hale", "jhale"],
    ],
    people: [
      ["u1", "Jessica Park", "jhale_"],
      ["u2", "Jess", "jesspark"],
    ],
    gold: { m1: "u2", m2: null },
  }),
  discordCase({
    id: "ambiguity-impostor-username",
    categories: ["impostor", "decoy-username", "handle-evidence"],
    members: [
      ["m1", "Ryan Cole", "ryan.cole"],
      ["m2", "Nina Patel", "nina.patel"],
    ],
    people: [
      ["u1", "Ryan Cole", "ninapatel"],
      ["u2", "R", "rcole"],
    ],
    gold: { m1: "u2", m2: null },
  }),
  discordCase({
    id: "ambiguity-chris-fits-two",
    categories: ["equal-fit", "nickname-legal"],
    members: [
      ["m1", "Chris Diaz", "chris.diaz"],
      ["m2", "Christina Diaz", "christina.diaz"],
    ],
    people: [["u1", "Chris D", "chrisd"]],
    gold: { m1: null, m2: null },
  }),
  discordCase({
    id: "ambiguity-sam-fits-two",
    categories: ["equal-fit", "nickname-legal", "handle-evidence"],
    members: [
      ["m1", "Samuel Lee", "samuel.lee"],
      ["m2", "Samantha Lee", "samantha.lee"],
    ],
    people: [
      ["u1", "Sam Lee", "samlee"],
      ["u2", "Samantha", "samantha.lee"],
    ],
    gold: { m1: null, m2: "u2" },
  }),
  discordCase({
    id: "ambiguity-three-daniels",
    categories: ["two-members-one-person", "nickname-legal", "handle-evidence"],
    members: [
      ["m1", "Daniel Kim", "daniel.kim"],
      ["m2", "Daniel Ross", "daniel.ross"],
      ["m3", "Danielle Park", "danielle.park"],
    ],
    people: [
      ["u1", "Danny", "danny_k"],
      ["u2", "Dani", "danielle.park"],
    ],
    gold: { m1: "u1", m2: null, m3: "u2" },
  }),
  discordCase({
    id: "ambiguity-same-full-name-twice",
    categories: ["one-member-many-people", "font-bold"],
    members: [["m1", "Lucas Silva", "lucas.silva"]],
    people: [
      ["u1", "Lucas Silva", "lsilva"],
      ["u2", "𝐋𝐮𝐜𝐚𝐬 𝐒𝐢𝐥𝐯𝐚", "lucas_silva_br"],
    ],
    gold: { m1: null },
  }),
  discordCase({
    id: "ambiguity-surname-only",
    categories: ["surname-only"],
    members: [["m1", "Hannah Schmidt", "hannah.schmidt"]],
    people: [["u1", "Peter Schmidt", "pschmidt"]],
    gold: { m1: null },
  }),
  slackCase({
    id: "ambiguity-slack-alex-fits-two",
    categories: ["equal-fit", "nickname-legal", "slack-personal-email"],
    members: [
      ["m1", "Alex Morgan", "alex.morgan"],
      ["m2", "Alexandra Morgan", "alexandra.morgan"],
    ],
    people: [["u1", "Alex M.", "Alex Morgan", "amorgan"]],
    gold: { m1: null, m2: null },
  }),
];
