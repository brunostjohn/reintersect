import { execSync } from "child_process";

execSync(
  `pnpm infisical run --env=prod --projectId=${process.env.INFISICAL_PROJECT_ID} --token=${process.env.INFISICAL_TOKEN} -- pnpm prisma generate --sql`,
  {
    stdio: "inherit",
  }
);
