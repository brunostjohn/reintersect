console.log("Step 1/2: Creating and configuring Meilisearch indices...");
await import("./meiliCreateAndConfigureIndices");

console.log("Step 2/2: Configuring Meilisearch embedders...");
await import("./meiliCreateEmbedders");

console.log("Meilisearch configuration complete!");
