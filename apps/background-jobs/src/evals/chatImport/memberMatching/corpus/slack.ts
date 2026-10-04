import { slackCase } from "#evals/chatImport/memberMatching/corpus/build";

export const SLACK_CASES = [
  slackCase({
    id: "slack-personal-email",
    categories: ["slack-personal-email", "first-name-only"],
    members: [
      ["m1", "Maya Ortiz", "maya"],
      ["m2", "Jonas Becker", "jonas"],
    ],
    people: [
      ["u1", "Maya", "Maya Ortiz", "maya.ortiz.92"],
      ["u2", "jonas", "Jonas Weber", "jonas.weber"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  slackCase({
    id: "slack-display-nickname",
    categories: ["slack-display-nickname", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Michael Brown", "mbrown"],
      ["m2", "Elizabeth Turner", "eturner"],
    ],
    people: [
      ["u1", "Mike", "Michael Brown", "michael.brown"],
      ["u2", "Liz", "Elizabeth Tanner", "liz.tanner"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  slackCase({
    id: "slack-email-local-part",
    categories: ["slack-email-local", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Katherine Nguyen", "knguyen"],
      ["m2", "Thomas Wright", "twright"],
    ],
    people: [
      ["u1", "Katherine", "", "katherine.nguyen"],
      ["u2", "Tom W", "Tom Wilson", "tom.wilson"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  slackCase({
    id: "slack-guests",
    categories: ["slack-guest", "nickname-legal", "first-name-only"],
    members: [
      ["m1", "Andrew Scott", "andrew.scott"],
      ["m2", "Patrick Doyle", "pdoyle"],
    ],
    people: [
      ["u1", "Andrew (Contractor)", "Andrew Scott", "andrew"],
      ["u2", "Pat", "Patricia Doyle", "patricia"],
    ],
    gold: { m1: "u1", m2: null },
  }),
  slackCase({
    id: "slack-real-name-personal-email",
    categories: ["slack-personal-email", "plain"],
    members: [["m1", "Daniel Kim", "daniel.kim"]],
    people: [["u1", "dkim", "Daniel Kim", "daniel.kim"]],
    gold: { m1: "u1" },
  }),
  slackCase({
    id: "slack-guest-duplicate",
    categories: ["slack-guest", "one-member-many-people"],
    members: [["m1", "Ryan Cole", "ryan.cole"]],
    people: [
      ["u1", "ryan", "Ryan Cole", "rcole"],
      ["u2", "Ryan C (guest)", "Ryan Cole", "ryan"],
    ],
    gold: { m1: null },
  }),
  slackCase({
    id: "slack-joke-display-name",
    categories: ["slack-display-nickname", "emoji", "nickname-legal"],
    members: [["m1", "Benjamin Hall", "bhall"]],
    people: [["u1", "🍕 pizza guy", "Ben Hall", "benhall"]],
    gold: { m1: "u1" },
  }),
  slackCase({
    id: "slack-email-of-another-member",
    categories: ["slack-email-local", "decoy-username", "nickname-legal"],
    members: [
      ["m1", "Jennifer Walsh", "jwalsh"],
      ["m2", "Jamie Walsh", "jamie.walsh"],
    ],
    people: [["u1", "Jen", "Jennifer Walsh", "jamie.walsh"]],
    gold: { m1: null, m2: null },
  }),
  slackCase({
    id: "slack-different-surname",
    categories: ["slack-display-nickname", "first-name-only"],
    members: [["m1", "Laura Bennett", "laura.bennett"]],
    people: [["u1", "Laura", "Laura Hughes", "laura.hughes"]],
    gold: { m1: null },
  }),
  slackCase({
    id: "slack-status-in-display-name",
    categories: ["slack-display-nickname", "emoji", "status-tag"],
    members: [["m1", "Sofia Rossi", "sofia"]],
    people: [["u1", "Sofia 🌴 OOO till 12/3", "Sofia Rossi", "srossi"]],
    gold: { m1: "u1" },
  }),
  slackCase({
    id: "slack-middle-names",
    categories: ["slack-email-local", "accents"],
    members: [["m1", "María José García", "mariajose.garcia"]],
    people: [["u1", "MJ", "Maria Garcia", "mj.garcia"]],
    gold: { m1: "u1" },
  }),
  slackCase({
    id: "slack-same-email-local-other-person",
    categories: ["slack-email-local", "nickname-legal", "first-name-only"],
    members: [["m1", "Thomas Wright", "tom"]],
    people: [["u1", "Tom", "Tom Baker", "tom"]],
    gold: { m1: null },
  }),
  slackCase({
    id: "slack-plain-personal-email",
    categories: ["slack-personal-email"],
    members: [["m1", "Ingrid Holm", "ingrid.holm"]],
    people: [["u1", "ingrid", "Ingrid Holm", "ingrid"]],
    gold: { m1: "u1" },
  }),
  slackCase({
    id: "slack-nicknames-with-initials",
    categories: ["slack-email-local", "nickname-legal"],
    members: [
      ["m1", "Robert Hayes", "rhayes"],
      ["m2", "Will Foster", "wfoster"],
    ],
    people: [
      ["u1", "Bob H", "Bob Hayes", "bob.hayes"],
      ["u2", "Will", "William F.", "will"],
    ],
    gold: { m1: "u1", m2: "u2" },
  }),
];
