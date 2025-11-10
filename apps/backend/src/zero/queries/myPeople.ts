import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "../";
import { zeroType as type } from "./typeHelper";

export const myPeople = syncedQueryWithContext(
  "myPeople",
  type([
    {
      memberId: "string",
      orgId: "string",
    },
  ]),
  (_: SessionContext, { memberId, orgId }) => {
    // CARRY OVER TODO: THIS NEEDS TO BE MORE ROBUST AND WORK BETTER. MASSIVE MASSIVE MASSIVE ASS TODO HERE
    // Limit count, rank by usefulness to the user. etc

    return builder.member
      .where("organizationId", "=", orgId)
      .where("id", "!=", memberId)
      .where("deactivated", "=", false)
      .whereExists("user", (q) =>
        q.where("firstName", "!=", "null").where("lastName", "!=", "null")
      )
      .related("user")
      .orderBy("createdAt", "desc");
  }
);

export type MyPeopleResult = QueryResultType<typeof myPeople>;
