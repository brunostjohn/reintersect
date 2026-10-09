import { Facehash } from "@reintersect/facehash";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { facehashInitials, facehashSvg } from "./facehashImage";

const OPEN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="192" height="192">';

const GLOW =
  '<defs><radialGradient id="fh-glow" cx="50%" cy="50%" r="100%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.15"/><stop offset="0.6" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>';

const serverMarkup = (id: string, name: string) =>
  render(Facehash, {
    props: { id, initials: facehashInitials(name), intensity3d: "medium", size: "100%" },
  }).body;

describe("facehashInitials", () => {
  it("takes the first letters of the first two words, uppercased, like FacehashAvatar", () => {
    expect(facehashInitials("mira  bianchi rossi")).toBe("MB");
    expect(facehashInitials("Ada")).toBe("A");
    expect(facehashInitials("   ")).toBe("");
  });
});

describe("facehashSvg", () => {
  it("flattens a rendered facehash into one standalone 192px svg", () => {
    const svg = facehashSvg(serverMarkup("member-7-62", "Mira Bianchi"));

    expect(svg.startsWith(`${OPEN}${GLOW}<rect width="100" height="100" fill="#`)).toBe(true);
    expect(svg).toContain('<rect width="100" height="100" fill="url(#fh-glow)"/><svg');
    expect(svg).toMatch(/<text[^>]*>\s*MB\s*<\/text>/);
    expect(svg).toContain('color="#000000"');
    expect(svg).not.toContain("foreignObject");
    expect(svg).not.toContain("<!--");
    expect(svg).not.toMatch(/<svg[^>]*data-facehash-face[^>]*style=/);
    expect(svg.endsWith("</svg></svg>")).toBe(true);
  });

  it("draws an anonymous face from its seed with no initials", () => {
    const svg = facehashSvg(serverMarkup("f3k9x2", ""));

    expect(facehashInitials("")).toBe("");
    expect(svg).toContain("data-facehash-face");
    expect(svg).not.toContain("<text");
    expect(svg).not.toBe(facehashSvg(serverMarkup("f7q1m0", "")));
  });

  it("keeps the same face for the same member and a different one for another", () => {
    const ada = facehashSvg(serverMarkup("member-ada", "Ada Lovelace"));

    expect(facehashSvg(serverMarkup("member-ada", "Ada Lovelace"))).toBe(ada);
    expect(facehashSvg(serverMarkup("member-grace", "Ada Lovelace"))).not.toBe(ada);
  });

  it("keeps a background the browser serialised as rgb and strips the plane's styles", () => {
    const markup = [
      '<span data-facehash="" style="width: 100%; background-color: rgb(59, 130, 246);">',
      '<span style="background: radial-gradient(rgba(255, 255, 255, 0.15) 0%, transparent 60%);"></span>',
      '<svg data-facehash-face="" viewBox="0 0 100 100" style="position: absolute; color: rgb(0, 0, 0);">',
      '<!----><g><text x="50">MB</text><foreignObject x="0"><span>MB</span></foreignObject></g>',
      "</svg></span>",
    ].join("");

    expect(facehashSvg(markup)).toBe(
      `${OPEN}${GLOW}<rect width="100" height="100" fill="rgb(59, 130, 246)"/><rect width="100" height="100" fill="url(#fh-glow)"/><svg data-facehash-face="" viewBox="0 0 100 100" color="#000000"><g><text x="50">MB</text></g></svg></svg>`,
    );
  });

  it("falls back to a plain blue tile when there is no face plane", () => {
    expect(facehashSvg("<span></span>")).toBe(
      `${OPEN}${GLOW}<rect width="100" height="100" fill="#3b82f6"/><rect width="100" height="100" fill="url(#fh-glow)"/></svg>`,
    );
  });
});
