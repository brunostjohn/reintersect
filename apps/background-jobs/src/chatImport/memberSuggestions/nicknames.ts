import { Array, HashSet, Option, pipe, Record } from "effect";

const NICKNAME_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["mike", "michael", "mikey", "mickey", "mick"],
  ["bob", "bobby", "rob", "robbie", "robert", "bert"],
  ["liz", "lizzie", "beth", "betty", "eliza", "elizabeth"],
  ["kate", "katie", "kat", "kathy", "katherine", "catherine", "cathy"],
  ["alex", "alexander", "alexandra", "aleksandr", "alexandr", "sasha"],
  ["dan", "danny", "daniel"],
  ["tom", "tommy", "thomas", "tomas"],
  ["will", "bill", "billy", "william", "liam"],
  ["jim", "jimmy", "jamie", "james"],
  ["jen", "jenny", "jennifer"],
  ["matt", "matty", "matthew"],
  ["nick", "nicky", "nicholas", "nicolas"],
  ["steve", "stevie", "steven", "stephen"],
  ["tony", "anthony"],
  ["ben", "benny", "benji", "benjamin"],
  ["josh", "joshua"],
  ["joe", "joey", "joseph"],
  ["dave", "davey", "david"],
  ["andy", "drew", "andrew"],
  ["pat", "patrick"],
  ["pat", "patty", "patricia"],
  ["jess", "jessie", "jessica"],
  ["sam", "sammy", "samuel"],
  ["sam", "sammy", "samantha"],
  ["chris", "kris", "christopher"],
  ["chris", "christina", "christine"],
  ["dima", "dmitry", "dmitri", "dmitrii", "dmitriy"],
];

const groupsByName = pipe(
  NICKNAME_GROUPS,
  Array.flatMap((names, group) => Array.map(names, (name) => ({ name, group }))),
  Array.groupBy((entry) => entry.name),
  Record.map((entries) => HashSet.fromIterable(Array.map(entries, (entry) => entry.group))),
);

export const areNicknames = (left: string, right: string) =>
  left !== right &&
  Option.exists(
    Option.all([Record.get(groupsByName, left), Record.get(groupsByName, right)]),
    ([leftGroups, rightGroups]) => HashSet.size(HashSet.intersection(leftGroups, rightGroups)) > 0,
  );
