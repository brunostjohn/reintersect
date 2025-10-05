import { Meilisearch } from "meilisearch";

const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL!,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

const membersTask = await meili.createIndex("members");
const circlesTask = await meili.createIndex("circles");
const postsTask = await meili.createIndex("posts");

await meili.tasks.waitForTask(membersTask.taskUid);
await meili.tasks.waitForTask(circlesTask.taskUid);
await meili.tasks.waitForTask(postsTask.taskUid);

const membersIndex = meili.index("members");
const circlesIndex = meili.index("circles");
const postsIndex = meili.index("posts");

const membersFilterUpdateTask = await membersIndex.updateFilterableAttributes([
  "id",
  "orgId",
  "userId",
]);
const membersSearchableUpdateTask = await membersIndex.updateSearchableAttributes([
  "name",
  "firstName",
  "lastName",
  "subtitle",
]);
const membersSortableUpdateTask = await membersIndex.updateSortableAttributes([
  "createdAt",
  "name",
  "firstName",
  "lastName",
]);
const membersDisplayedUpdateTask = await membersIndex.updateDisplayedAttributes([
  "avatar",
  "createdAt",
  "firstName",
  "id",
  "lastName",
  "name",
  "orgId",
  "subtitle",
  "userId",
]);

await meili.tasks.waitForTask(membersFilterUpdateTask.taskUid);
await meili.tasks.waitForTask(membersSearchableUpdateTask.taskUid);
await meili.tasks.waitForTask(membersSortableUpdateTask.taskUid);
await meili.tasks.waitForTask(membersDisplayedUpdateTask.taskUid);

const circlesFilterUpdateTask = await circlesIndex.updateFilterableAttributes([
  "id",
  "orgId",
  "slug",
]);
const circlesSearchableUpdateTask = await circlesIndex.updateSearchableAttributes([
  "name",
  "emoji",
  "slug",
]);
const circlesSortableUpdateTask = await circlesIndex.updateSortableAttributes(["name"]);
const circlesDisplayedUpdateTask = await circlesIndex.updateDisplayedAttributes([
  "emoji",
  "id",
  "name",
  "orgId",
  "slug",
]);

await meili.tasks.waitForTask(circlesFilterUpdateTask.taskUid);
await meili.tasks.waitForTask(circlesSearchableUpdateTask.taskUid);
await meili.tasks.waitForTask(circlesSortableUpdateTask.taskUid);
await meili.tasks.waitForTask(circlesDisplayedUpdateTask.taskUid);

const postsFilterUpdateTask = await postsIndex.updateFilterableAttributes([
  "id",
  "orgId",
  "createdAt",
  "teamId",
]);
const postsSearchableUpdateTask = await postsIndex.updateSearchableAttributes([
  "titleWithoutMarkdown",
  "contentWithoutMarkdown",
  "betterTitle",
  "summaryWithoutMarkdown",
  "authorFirstName",
  "authorLastName",
]);
const postsSortableUpdateTask = await postsIndex.updateSortableAttributes(["createdAt"]);
const postsDisplayedUpdateTask = await postsIndex.updateDisplayedAttributes([
  "authorAvatar",
  "authorEmail",
  "authorFirstName",
  "authorLastName",
  "authorSubtitle",
  "betterTitle",
  "content",
  "contentMarkdown",
  "contentWithoutMarkdown",
  "createdAt",
  "id",
  "orgId",
  "summary",
  "summaryWithoutMarkdown",
  "teamId",
  "teamSlug",
  "title",
  "titleMarkdown",
  "titleWithoutMarkdown",
]);

await meili.tasks.waitForTask(postsFilterUpdateTask.taskUid);
await meili.tasks.waitForTask(postsSearchableUpdateTask.taskUid);
await meili.tasks.waitForTask(postsSortableUpdateTask.taskUid);
await meili.tasks.waitForTask(postsDisplayedUpdateTask.taskUid);
