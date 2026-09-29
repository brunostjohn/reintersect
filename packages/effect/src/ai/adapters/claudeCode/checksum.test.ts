import { describe, expect, it } from "vitest";
import { patchClaudeCodeCch, xxHash64 } from "#ai/adapters/claudeCode/checksum";
import { CCH_SEED } from "#ai/adapters/claudeCode/constants";

const encoder = new TextEncoder();

const GOLDEN_BODY = `{"model":"claude-sonnet-5-5","messages":[{"role":"user","content":"A"}],"max_tokens":128000,"stream":true,"system":[{"type":"text","text":"x-anthropic-billing-header: cc_version=2.1.284.12a; cc_entrypoint=sdk-cli; cch=00000;"}]}`;
const GOLDEN_NORMALIZED = `{"model":"","messages":[{"role":"user","content":"A"}],"stream":true,"system":[{"type":"text","text":"x-anthropic-billing-header: cc_version=2.1.284.12a; cc_entrypoint=sdk-cli; cch=00000;"}]}`;

const billingText = (cch: string) =>
  `x-anthropic-billing-header: cc_version=2.1.284.12a; cc_entrypoint=sdk-cli; ${cch};`;

const bodyWith = (system: ReadonlyArray<unknown>, overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    model: "claude-opus-5",
    messages: [],
    max_tokens: 1,
    stream: true,
    system,
    ...overrides,
  });

describe("xxHash64", () => {
  it("implements the standard vectors", () => {
    expect(xxHash64(encoder.encode("")).toString(16)).toBe("ef46db3751d8e999");
    expect(xxHash64(encoder.encode("hello")).toString(16)).toBe("26c7827d889f6da3");
  });
});

describe("patchClaudeCodeCch", () => {
  it("reproduces the pinned normalized-body checksum", () => {
    // biome-ignore lint/suspicious/noBitwiseOperators: the cch keeps the low 20 hash bits
    const checksum = (xxHash64(encoder.encode(GOLDEN_NORMALIZED), CCH_SEED) & 0xfffffn)
      .toString(16)
      .padStart(5, "0");

    expect(checksum).toBe("34029");
    expect(patchClaudeCodeCch(GOLDEN_BODY)).toContain("cch=34029");
  });

  it("normalizes only the top-level model and max_tokens", () => {
    const body = {
      model: "claude-opus-5",
      messages: [{ role: "user", content: "cch=00000", model: "nested", max_tokens: 7 }],
      max_tokens: 64_000,
      stream: true,
      system: [
        { type: "text", text: billingText("cch=00000") },
        { type: "text", text: "fake cch=00000" },
      ],
      tools: [{ name: "probe", description: "model max_tokens cch=00000" }],
    };

    const patched = JSON.parse(patchClaudeCodeCch(JSON.stringify(body))) as typeof body;

    expect(patched.system[0].text).toMatch(/; cch=[0-9a-f]{5};$/u);
    expect(patched.system[0].text).not.toContain("cch=00000");
    expect(patched.messages).toEqual(body.messages);
    expect(patched.system[1]).toEqual(body.system[1]);
    expect(patched.tools).toEqual(body.tools);
    expect(patched.model).toBe("claude-opus-5");
    expect(patched.max_tokens).toBe(64_000);
  });

  it("leaves an already patched body byte-identical", () => {
    const body = bodyWith([{ type: "text", text: billingText("cch=abc12") }]);

    expect(patchClaudeCodeCch(body)).toBe(body);
  });

  it("is idempotent across repeated patches", () => {
    const patched = patchClaudeCodeCch(GOLDEN_BODY);

    expect(patchClaudeCodeCch(patched)).toBe(patched);
  });

  it("rejects malformed bodies before any network call", () => {
    expect(() => patchClaudeCodeCch("[]")).toThrow(/not a JSON object/u);
    expect(() => patchClaudeCodeCch(bodyWith([]))).toThrow(/missing the billing system block/u);
    expect(() =>
      patchClaudeCodeCch(bodyWith([{ type: "text", text: "You are helpful." }])),
    ).toThrow(/invalid billing block/u);
    expect(() =>
      patchClaudeCodeCch(bodyWith([{ type: "text", text: billingText("cch=zzz") }])),
    ).toThrow(/invalid cch billing value/u);
    expect(() =>
      patchClaudeCodeCch(
        JSON.stringify({
          messages: [],
          max_tokens: 1,
          system: [{ type: "text", text: billingText("cch=00000") }],
        }),
      ),
    ).toThrow(/missing model or max_tokens/u);
    expect(() =>
      patchClaudeCodeCch(
        JSON.stringify({
          model: "claude-opus-5",
          messages: [],
          system: [{ type: "text", text: billingText("cch=00000") }],
        }),
      ),
    ).toThrow(/missing model or max_tokens/u);
  });
});
