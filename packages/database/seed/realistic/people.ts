import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
} from "@reintersect/database/seedIds";
import { Array } from "effect";
import { seedId } from "./ids";

export interface SeedPerson {
  readonly key: string;
  readonly userId: string;
  readonly memberId: string;
  readonly firstName: string;
  readonly lastName: string | null;
  readonly email: string;
  readonly subtitle: string | null;
  readonly role: "owner" | "admin" | "member";
  readonly speaks: boolean;
  readonly newUser: boolean;
  readonly newMember: boolean;
}

const FIXTURE_PEOPLE = [
  { key: "ada", firstName: "Ada", subtitle: "Product" },
  { key: "kai", firstName: "Kai", subtitle: "Backend" },
  { key: "mira", firstName: "Mira", subtitle: "Design" },
  { key: "theo", firstName: "Theo", subtitle: "Growth" },
  { key: "juno", firstName: "Juno", subtitle: "Platform" },
  { key: "noor", firstName: "Noor", subtitle: "Operations" },
] as const;

export const fixtureEmail = (key: string) => `${key}@seed.reintersect.test`;

const fixturePerson = (key: string, firstName: string, subtitle: string | null): SeedPerson => ({
  key,
  userId: seedId("rsu", key),
  memberId: seedId("rsm", key),
  firstName,
  lastName: null,
  email: fixtureEmail(key),
  subtitle,
  role: "member",
  speaks: true,
  newUser: true,
  newMember: true,
});

const login = (
  person: Omit<SeedPerson, "speaks" | "newUser" | "newMember" | "subtitle">,
  speaks: boolean,
): SeedPerson => ({ ...person, subtitle: null, speaks, newUser: false, newMember: false });

export const workspacePeople = (): ReadonlyArray<SeedPerson> => [
  login(
    {
      key: "bruno",
      userId: BRUNO_USER_ID,
      memberId: BRUNO_MEMBER_ID,
      firstName: "Bruno",
      lastName: "St John",
      email: "brunost.john@icloud.com",
      role: "owner",
    },
    true,
  ),
  login(
    {
      key: "fabia",
      userId: FABIA_USER_ID,
      memberId: FABIA_MEMBER_ID,
      firstName: "Fabia",
      lastName: "Becaus",
      email: "fabia@reintersect.com",
      role: "member",
    },
    true,
  ),
  login(
    {
      key: "austin",
      userId: AUSTIN_USER_ID,
      memberId: AUSTIN_MEMBER_ID,
      firstName: "Austin",
      lastName: "Powers",
      email: "austin@reintersect.com",
      role: "admin",
    },
    true,
  ),
  login(
    {
      key: "brunore",
      userId: BRUNO_RE_USER_ID,
      memberId: BRUNO_RE_MEMBER_ID,
      firstName: "Bruno",
      lastName: "St John",
      email: "bruno@reintersect.com",
      role: "admin",
    },
    false,
  ),
  ...Array.map(FIXTURE_PEOPLE, ({ key, firstName, subtitle }) =>
    fixturePerson(key, firstName, subtitle),
  ),
];

export interface LoadtestPeopleOptions {
  readonly prefix: string;
  readonly members: number;
}

export const loadtestPeople = ({ prefix, members }: LoadtestPeopleOptions) => {
  const named = Array.map(workspacePeople(), (person) => ({
    ...person,
    memberId: seedId(`${prefix}m`, person.key),
    newMember: true,
  }));
  const extra = Array.map(Array.range(1, Math.max(1, members - named.length)), (index) => ({
    ...fixturePerson(`teammate${index}`, "Teammate", null),
    userId: seedId(`${prefix}u`, `teammate${index}`),
    memberId: seedId(`${prefix}m`, `teammate${index}`),
    lastName: String(index),
    email: `teammate${index}@loadtest.reintersect.test`,
    speaks: false,
  }));

  return Array.appendAll(named, members > named.length ? extra : []);
};

export const speakingPeople = (people: ReadonlyArray<SeedPerson>) =>
  Array.filter(people, ({ speaks }) => speaks);

export const personByKey = (people: ReadonlyArray<SeedPerson>, key: string) =>
  Array.findFirst(people, (person) => person.key === key);
