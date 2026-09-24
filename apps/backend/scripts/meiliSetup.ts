console.log("Step 1/3: Creating and configuring Meilisearch indices...");
await import("./meiliCreateAndConfigureIndices");

console.log("Step 2/3: Setting up Meilisearch embedders...");
await import("./meiliCreateEmbedders");

if (process.env.MEILISEARCH_SKIP_MIGRATE === "true") {
  console.log("Step 3/3: Skipped the data migration because MEILISEARCH_SKIP_MIGRATE is true.");
} else {
  console.log("Step 3/3: Migrating data to Meilisearch...");
  await import("./meiliMigrateScript");
}

console.log("Meilisearch setup complete!");
