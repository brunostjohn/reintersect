import { defineQueries } from "@reintersect/database/zero";
import { circleQueries } from "@/queries/circles";
import { mySearches } from "@/queries/mySearches";
import { notificationQueries } from "@/queries/notifications";
import { orgQueries } from "@/queries/orgs";
import { personQueries } from "@/queries/people";
import { postQueries } from "@/queries/posts";
import { repliesQueries } from "@/queries/replies";

export const queries = defineQueries({
  circles: circleQueries,
  orgs: orgQueries,
  people: personQueries,
  posts: postQueries,
  searches: mySearches,
  notifications: notificationQueries,
  replies: repliesQueries,
});
