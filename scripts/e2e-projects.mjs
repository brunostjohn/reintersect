import { pathToFileURL } from "node:url";

const STANDARD_PROJECTS = [
  "chromium",
  "authenticated chromium",
  "public API",
  "public API browser",
];
const RELEASE_PROJECTS = ["firefox", "webkit", "authenticated firefox", "authenticated webkit"];
const VIRTUAL_PROJECTS = ["virtual chromium"];

export const getE2EProjects = (cohort, release = false) => {
  if (cohort === "virtual") return VIRTUAL_PROJECTS;
  if (cohort !== "standard") throw new RangeError(`Unknown E2E cohort: ${cohort}`);

  return release ? [...STANDARD_PROJECTS, ...RELEASE_PROJECTS] : STANDARD_PROJECTS;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cohort, ...options] = process.argv.slice(2);

  if (!cohort || options.length > 1 || options.some((option) => option !== "--release")) {
    process.stderr.write("Usage: node scripts/e2e-projects.mjs standard|virtual [--release]\n");
    process.exitCode = 2;
  } else {
    try {
      process.stdout.write(`${getE2EProjects(cohort, options.includes("--release")).join("\n")}\n`);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
    }
  }
}
