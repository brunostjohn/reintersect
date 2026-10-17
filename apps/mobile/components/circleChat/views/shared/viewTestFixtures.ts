import type { ConversationPhase } from "@reintersect/effect/schema";
import type {
  BoardSource,
  BoardStatusSource,
} from "@/components/circleChat/views/board/boardColumns";
import {
  cardRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
} from "@/components/chat/model/chatRowFixtures";

export const FIXTURE_ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };

export const FIXTURE_THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };

export const FIXTURE_CONTEXT = { viewerId: memberIdOf(FIXTURE_THEO.id), teamSlug: "launch" };

const FIXTURE_NOW = Date.parse("2026-10-09T09:00:00.000Z");

const MINUTE_MS = 60_000;

export interface FixtureCardOptions {
  readonly id: string;
  readonly phase: ConversationPhase;
  readonly title?: string;
  readonly people?: ReadonlyArray<FixturePerson>;
  readonly waitingOn?: ReadonlyArray<FixturePerson>;
  readonly minutes?: number;
  readonly messages?: number;
  readonly decided?: boolean;
  readonly status?: BoardStatusSource;
}

export const fixtureCard = ({
  id,
  phase,
  title = id,
  people = [FIXTURE_ADA],
  waitingOn = [],
  minutes = 5,
  messages = 1,
  decided = false,
  status,
}: FixtureCardOptions): BoardSource => {
  const lastMessageAt = FIXTURE_NOW - minutes * MINUTE_MS;
  const row = cardRow({
    conversation: id,
    title,
    titleSource: "machine",
    phase,
    phaseSource: "machine",
    phaseChangedAt: lastMessageAt,
    createdAt: lastMessageAt - 3 * 24 * 60 * MINUTE_MS,
    lastMessageAt,
    whereStands: null,
    starter: people[0] ?? FIXTURE_THEO,
    members: people.map((person) => ({
      memberId: memberIdOf(person.id),
      participant: true,
      waitingOn: waitingOn.includes(person),
      member: memberRow(person),
    })),
    statusChanges: [],
    commentCount: messages,
    agreed: null,
    decided,
  });

  return { ...row, circleStatusId: status?.id ?? null, circleStatus: status };
};

export const fixtureStatus = (
  id: string,
  phase: ConversationPhase,
  label: string,
  position: number,
): BoardStatusSource => ({ id: `status-${id}`, phase, label, state: "active", position });
