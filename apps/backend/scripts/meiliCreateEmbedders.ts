import { Meilisearch } from "meilisearch";

const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL!,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

const membersIndex = meili.index("members");
const circlesIndex = meili.index("circles");
const postsIndex = meili.index("posts");
const commentsIndex = meili.index("comments");

const embeddersUpdateTask = await membersIndex.updateEmbedders({
  "members-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate: "A workspace member named {{doc.firstName}} {{doc.lastName}}",
  },
});

await meili.tasks.waitForTask(embeddersUpdateTask.taskUid);

const circlesEmbeddersUpdateTask = await circlesIndex.updateEmbedders({
  "circles-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate: "A circle named {{doc.name}}",
  },
});

await meili.tasks.waitForTask(circlesEmbeddersUpdateTask.taskUid);

const postsEmbeddersUpdateTask = await postsIndex.updateEmbedders({
  "posts-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate:
      "A conversation titled {{doc.titleWithoutMarkdown}} in the circle {{doc.teamName}} {% if doc.summaryWithoutMarkdown %}where {{doc.summaryWithoutMarkdown}}{%else%}with the content {{doc.contentWithoutMarkdown | truncatewords: 20}}{% endif %} by {{doc.authorFirstName}} {{doc.authorLastName}}",
  },
});

await meili.tasks.waitForTask(postsEmbeddersUpdateTask.taskUid);

const commentsEmbeddersUpdateTask = await commentsIndex.updateEmbedders({
  "comments-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate:
      "A reply to a conversation named {{doc.repliesToPostTitleMarkdown}} with the content {{doc.contentMarkdown | truncatewords: 20}} by {{doc.authorFirstName}} {{doc.authorLastName}}",
  },
});

await meili.tasks.waitForTask(commentsEmbeddersUpdateTask.taskUid);
