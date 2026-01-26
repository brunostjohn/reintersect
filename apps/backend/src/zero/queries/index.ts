import { defineQueries } from "@rocicorp/zero";
import { circleQueries } from "./circles";
import { orgQueries } from "./orgs";
import { personQueries } from "./people";
import { postQueries } from "./posts";
import { mySearches } from "./mySearches";
import { notifications } from "./notifications";

export const queries = defineQueries({
  circles: circleQueries,
  orgs: orgQueries,
  people: personQueries,
  posts: postQueries,
  searches: mySearches,
  notifications: notifications,
});
