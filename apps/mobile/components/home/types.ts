import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

type MyCircle = QueryResultType<typeof queries.circles.myCircles>[number];

export type HomeTeam = NonNullable<MyCircle["team"]>;

export type HomeCircleMembership = Omit<MyCircle, "team">;

type Person = QueryResultType<typeof queries.people.myPeople>[number];

export type HomePersonConversation = Person["fromConversations"][number];
