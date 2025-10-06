import { Meilisearch } from "meilisearch";

const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL!,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

const membersTask = await meili.createIndex("members", {
  primaryKey: "id",
});
const circlesTask = await meili.createIndex("circles", {
  primaryKey: "id",
});
const postsTask = await meili.createIndex("posts", {
  primaryKey: "id",
});
const commentsTask = await meili.createIndex("comments", {
  primaryKey: "id",
});

await meili.tasks.waitForTask(membersTask.taskUid);
await meili.tasks.waitForTask(circlesTask.taskUid);
await meili.tasks.waitForTask(postsTask.taskUid);
await meili.tasks.waitForTask(commentsTask.taskUid);

const membersIndex = meili.index("members");
const circlesIndex = meili.index("circles");
const postsIndex = meili.index("posts");
const commentsIndex = meili.index("comments");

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
  "teamEmoji",
  "teamName",
]);

await meili.tasks.waitForTask(postsFilterUpdateTask.taskUid);
await meili.tasks.waitForTask(postsSearchableUpdateTask.taskUid);
await meili.tasks.waitForTask(postsSortableUpdateTask.taskUid);
await meili.tasks.waitForTask(postsDisplayedUpdateTask.taskUid);

const commentsFilterUpdateTask = await commentsIndex.updateFilterableAttributes([
  "id",
  "orgId",
  "teamId",
  "createdAt",
]);
const commentsSearchableUpdateTask = await commentsIndex.updateSearchableAttributes([
  "contentWithoutMarkdown",
]);
const commentsSortableUpdateTask = await commentsIndex.updateSortableAttributes(["createdAt"]);
const commentsDisplayedUpdateTask = await commentsIndex.updateDisplayedAttributes([
  "id",
  "orgId",
  "teamId",
  "teamSlug",
  "teamEmoji",
  "teamName",
  "postId",
  "createdAt",
  "content",
  "contentMarkdown",
  "contentWithoutMarkdown",
  "authorFirstName",
  "authorLastName",
  "authorEmail",
  "authorAvatar",
  "authorSubtitle",
  "repliesToPostId",
  "repliesToPostTitleMarkdown",
  "repliesToPostSummaryMarkdown",
]);
await meili.tasks.waitForTask(commentsFilterUpdateTask.taskUid);
await meili.tasks.waitForTask(commentsSearchableUpdateTask.taskUid);
await meili.tasks.waitForTask(commentsSortableUpdateTask.taskUid);
await meili.tasks.waitForTask(commentsDisplayedUpdateTask.taskUid);
