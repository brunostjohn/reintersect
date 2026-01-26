console.log("Step 1/3: Creating and configuring Meilisearch indices...");
await import("./meiliCreateAndConfigureIndices");

console.log("Step 2/3: Setting up Meilisearch embedders...");
await import("./meiliCreateEmbedders");

console.log("Step 3/3: Migrating data to Meilisearch...");
await import("./meiliMigrateScript");

console.log("Meilisearch setup complete!");
