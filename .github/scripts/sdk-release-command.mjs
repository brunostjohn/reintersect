import { execFileSync } from "node:child_process";

const fail = (message) => {
  throw new Error(message);
};

export const runCommand = ({ command, args, cwd }) => {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return fail(`${command} ${args[0] ?? "command"} failed.`);
  }
};
