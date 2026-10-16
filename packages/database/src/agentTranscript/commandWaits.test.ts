import { describe, expect, it } from "vitest";
import { commandWaits } from "./commandWaits";

describe("commandWaits", () => {
  it.each([
    "gh pr checks 2221 --watch --interval 60",
    "gh -R reintersect/reintersect pr checks 2221 --watch",
    "gh pr checks --watch=true",
    "gh run watch 123 --exit-status",
    "cd /workspace && gh run watch 123",
    "/bin/bash -lc 'gh pr checks 2221 --watch'",
    "sleep 60",
    "sleep 1m 30s",
    "sleep 30; gh pr checks 2221",
    "while true; do gh pr checks 2221; sleep 30; done",
    'while [ "$state" = pending ]; do sleep 30; done',
    "gh pr checks 2221 --watch > /tmp/checks.log 2>&1",
    "sleep 60 # check again later",
    "printf ok # no watch here\nsleep 60",
    "# Wait for CI's result\ngh pr checks 42 --watch",
  ])("recognizes the foreground wait %s", (command) => {
    expect(commandWaits(command)).toBe(true);
  });

  it.each([
    "gh pr checks 2221",
    "gh pr checks 2221 --watch=false",
    "gh run view 123",
    "pnpm test --watch",
    "sleep --help",
    "echo 'gh pr checks 2221 --watch'",
    'printf "%s" "sleep 60"',
    "rg 'gh run watch' apps",
    "cat <<'EOF'\nsleep 60\nEOF",
    "gh pr checks 2221 -- --watch",
    "pnpm build # retry with backoff; sleep 60",
    "printf ok > sleep 60",
    "printf ok 2> sleep 60",
    "printf ok < sleep 60",
    "printf ok >> sleep 60",
    "pnpm build # don't sleep 60",
  ])("does not mistake ordinary work or quoted text for a wait: %s", (command) => {
    expect(commandWaits(command)).toBe(false);
  });
});
