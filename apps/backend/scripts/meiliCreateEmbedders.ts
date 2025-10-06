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
    documentTemplate: "",
  },
});

await meili.tasks.waitForTask(embeddersUpdateTask.taskUid);

const circlesEmbeddersUpdateTask = await circlesIndex.updateEmbedders({
  "circles-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate: "",
  },
});

await meili.tasks.waitForTask(circlesEmbeddersUpdateTask.taskUid);

const postsEmbeddersUpdateTask = await postsIndex.updateEmbedders({
  "posts-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate: "",
  },
});

await meili.tasks.waitForTask(postsEmbeddersUpdateTask.taskUid);

const commentsEmbeddersUpdateTask = await commentsIndex.updateEmbedders({
  "comments-openai": {
    model: "text-embedding-3-small",
    source: "openAi",
    apiKey: process.env.OPENAI_API_KEY,
    documentTemplate: "",
  },
});

await meili.tasks.waitForTask(commentsEmbeddersUpdateTask.taskUid);
