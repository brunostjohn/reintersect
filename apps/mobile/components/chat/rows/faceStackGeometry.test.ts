/// <reference types="jest" />

import { coveredFacePath, FACE_STACK_OVERFLOW_MAX, faceStackCount } from "./faceStackGeometry";

describe("faceStackCount", () => {
  it("shows the overflow as +N", () => {
    expect(faceStackCount(3)).toStrictEqual({ label: "+3", wide: false });
  });

  it("shrinks two-digit counts", () => {
    expect(faceStackCount(12)).toStrictEqual({ label: "+12", wide: true });
  });

  it("caps the count at +99", () => {
    expect(faceStackCount(250)).toStrictEqual({ label: `+${FACE_STACK_OVERFLOW_MAX}`, wide: true });
  });
});

describe("coveredFacePath", () => {
  it("cuts the next face's circle out of an xs face", () => {
    expect(coveredFacePath("xs")).toBe(
      "M0 0H16V16H0Z M8.5 8 a9.5 9.5 0 1 0 19 0 a9.5 9.5 0 1 0 -19 0Z",
    );
  });
});
