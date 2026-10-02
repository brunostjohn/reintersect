import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { parseShellReads } from "./shellReads.ts";

const readsOf = (command: string) => Option.getOrUndefined(parseShellReads(command));

describe("parseShellReads reads", () => {
  it.each([
    ["cat spike-notes.md", ["spike-notes.md"]],
    ["cat -n src/a.ts src/b.ts", ["src/a.ts", "src/b.ts"]],
    ["sed -n 1,120p src/lib/retry.ts", ["src/lib/retry.ts"]],
    ["sed -n '200,$p' src/lib/retry.ts", ["src/lib/retry.ts"]],
    ["sed -n -e '1,5p' -e '40p' src/lib/retry.ts", ["src/lib/retry.ts"]],
    ["head -n 40 README.md", ["README.md"]],
    ["head -40 README.md", ["README.md"]],
    ["tail -n +20 CHANGELOG.md", ["CHANGELOG.md"]],
    ["nl -ba src/lib/retry.ts", ["src/lib/retry.ts"]],
    ["nl -b a src/lib/retry.ts", ["src/lib/retry.ts"]],
    ["nl -ba src/lib/retry.ts | sed -n '1,80p'", ["src/lib/retry.ts"]],
    ["cat 'docs/a file.md' | head -n 20", ["docs/a file.md"]],
    [`cat "docs/\\"quoted\\".md"`, [`docs/"quoted".md`]],
    ["/usr/bin/cat package.json", ["package.json"]],
  ])("reads %s", (command, paths) => {
    expect(readsOf(command)).toStrictEqual(paths.map((path) => ({ kind: "read", path })));
  });
});

describe("parseShellReads searches and listings", () => {
  it("searches with ripgrep and grep", () => {
    expect(readsOf("rg beta .")).toStrictEqual([{ kind: "search", query: "beta", path: "." }]);
    expect(readsOf("rg -n --glob '*.ts' 'retry(' src")).toStrictEqual([
      { kind: "search", query: "retry(", path: "src" },
    ]);
    expect(readsOf("rg -e foo -e bar")).toStrictEqual([
      { kind: "search", query: "foo", path: undefined },
    ]);
    expect(readsOf("grep -rlw beta . 2>/dev/null")).toStrictEqual([
      { kind: "search", query: "beta", path: "." },
    ]);
    expect(readsOf("grep -rn --include='*.ts' backoff src 2>&1")).toStrictEqual([
      { kind: "search", query: "backoff", path: "src" },
    ]);
  });

  it("turns a filtered read or listing into a search", () => {
    expect(readsOf("cat src/a.ts | grep -n retry")).toStrictEqual([
      { kind: "search", query: "retry", path: "src/a.ts" },
    ]);
    expect(readsOf("rg --files | rg test")).toStrictEqual([
      { kind: "search", query: "test", path: undefined },
    ]);
  });

  it("lists with ls, rg --files and find", () => {
    expect(readsOf("ls")).toStrictEqual([{ kind: "list" }]);
    expect(readsOf("ls -la src/lib")).toStrictEqual([{ kind: "list", path: "src/lib" }]);
    expect(readsOf("rg --files src | head -n 50")).toStrictEqual([{ kind: "list", path: "src" }]);
    expect(readsOf("find src -type f")).toStrictEqual([{ kind: "list", path: "src" }]);
    expect(readsOf("find . -name '*.svelte'")).toStrictEqual([
      { kind: "search", query: "*.svelte", path: "." },
    ]);
  });
});

describe("parseShellReads leaves real commands alone", () => {
  it.each([
    ["pnpm test"],
    ["uname -a && ls -la"],
    ["cd src; ls"],
    ["cat a.ts > b.ts"],
    ["cat a.ts >> b.ts"],
    ["ls > files.txt"],
    ["cat a.ts | tee b.ts"],
    ["rg -l foo | xargs rm"],
    ["sed -i 's/a/b/' a.ts"],
    ["sed -i.bak -n 1p a.ts"],
    ["sed -ni 1p a.ts"],
    ["sed -n 's/a/b/p' a.ts"],
    ["sed -n '1,5p;w out.txt' a.ts"],
    ["sed -n -f script.sed a.ts"],
    ["sed 1,5p a.ts"],
    ["find . -name '*.tmp' -delete"],
    ["find . -type f -exec rm {} +"],
    ["rg --pre ./decode.sh secret"],
    ["tail -f logs/dev.log"],
    ["sort -o sorted.txt names.txt"],
    ["rg foo | sort -ofound.txt"],
    ["cat"],
    ["cat -"],
    ["cat $HOME/notes.md"],
    ["cat src/*.ts"],
    ["grep -rn --include=*.ts backoff src"],
    ["cat ~/notes.md"],
    [`cat "$(ls | head -1)"`],
    ["cat `ls`"],
    ["FOO=1 cat a.ts"],
    ["cat a.ts &"],
    ["cat a.ts\nrm a.ts"],
    ["(cat a.ts)"],
    ["cat a.ts # read it"],
    ["head -n"],
    ["cat a.ts | wc -l > count.txt"],
  ])("does not read %j", (command) => {
    expect(parseShellReads(command)).toStrictEqual(Option.none());
  });
});
