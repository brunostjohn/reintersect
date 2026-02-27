import { defineQueries } from "@reintersect/database/zero";
import { circleQueries } from "./circles";
import { mySearches } from "./mySearches";
import { notifications } from "./notifications";
import { orgQueries } from "./orgs";
import { personQueries } from "./people";
import { postQueries } from "./posts";

export const queries = defineQueries({
  circles: circleQueries,
  orgs: orgQueries,
  people: personQueries,
  posts: postQueries,
  searches: mySearches,
  notifications: notifications,
});
