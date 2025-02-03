/* eslint-disable */
import { db } from "./db";
import { main } from "./index";

async function init() {
  await db.$connect();
  try {
    await main();
  } catch (e) {
    console.error("failed to seed db. error below:");
    console.error(e);
    process.exit(1);
  } finally {
    await db.$disconnect();
  }
}

init()
  .catch((e) => {
    console.error("failed to seed db. error below:");
    console.error(e);
    process.exit(1);
  })
  .then(() => {
    console.log("done seeding database");
    process.exit(0);
  });
