import { describe, expect, it } from "vitest";
import { sanitizeFileName } from "./sanitizeFileName";

describe("sanitizeFileName", () => {
  it("returns simple ASCII filenames unchanged", () => {
    expect(sanitizeFileName("image.png")).toBe("image.png");
    expect(sanitizeFileName("my-file_v2.pdf")).toBe("my-file_v2.pdf");
    expect(sanitizeFileName("test file (1).txt")).toBe("test file (1).txt");
  });

  it("replaces U+202F (narrow no-break space) used by macOS before AM/PM", () => {
    expect(sanitizeFileName("Screenshot 2026-05-01 at 3.07.57\u202FPM.png")).toBe(
      "Screenshot 2026-05-01 at 3.07.57 PM.png",
    );
  });

  it("replaces U+202F in screen recording filenames", () => {
    expect(sanitizeFileName("Screen Recording 2026-04-29 at 11.02.41\u202FAM.mov")).toBe(
      "Screen Recording 2026-04-29 at 11.02.41 AM.mov",
    );
  });

  it("transliterates accented Latin characters", () => {
    expect(sanitizeFileName("café.png")).toBe("cafe.png");
    expect(sanitizeFileName("naïve résumé.pdf")).toBe("naive resume.pdf");
    expect(sanitizeFileName("über.txt")).toBe("uber.txt");
  });

  it("strips characters that cannot be transliterated", () => {
    expect(sanitizeFileName("photo📸.jpg")).toBe("photo.jpg");
  });

  it("falls back to 'file' when name is entirely non-transliterable", () => {
    expect(sanitizeFileName("文件.png")).toBe("file.png");
  });

  it("handles empty filename", () => {
    expect(sanitizeFileName("")).toBe("file");
  });

  it("handles filename without extension", () => {
    expect(sanitizeFileName("README")).toBe("README");
    expect(sanitizeFileName("café")).toBe("cafe");
  });

  it("preserves dotfiles", () => {
    expect(sanitizeFileName(".gitignore")).toBe(".gitignore");
  });
});
