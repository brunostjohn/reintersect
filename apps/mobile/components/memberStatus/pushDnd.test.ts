/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { dndSilencesPush } from "./pushDnd";

const RING = "/person/member-1/call/call-1";
const MESSAGE = "/person/member-1";

const dndWithCallsRinging = (callRing: boolean) => !callRing;
const dndSilencingCalls = () => true;
const available = () => false;

describe("dndSilencesPush", () => {
  it("shows everything before presence is known", () => {
    expect(
      dndSilencesPush({ silencesAlert: null, inActiveWorkspace: true, pathname: MESSAGE }),
    ).toBe(false);
  });

  it("shows everything outside Do not disturb", () => {
    expect(
      dndSilencesPush({ silencesAlert: available, inActiveWorkspace: true, pathname: MESSAGE }),
    ).toBe(false);
  });

  it("silences alerts in Do not disturb but lets a call ring", () => {
    const base = { silencesAlert: dndWithCallsRinging, inActiveWorkspace: true };

    expect(dndSilencesPush({ ...base, pathname: MESSAGE })).toBe(true);
    expect(dndSilencesPush({ ...base, pathname: null })).toBe(true);
    expect(dndSilencesPush({ ...base, pathname: RING })).toBe(false);
  });

  it("treats a call recap as an alert, not a ring", () => {
    expect(
      dndSilencesPush({
        silencesAlert: dndWithCallsRinging,
        inActiveWorkspace: true,
        pathname: `${RING}/summary`,
      }),
    ).toBe(true);
  });

  it("silences the ring too when calls don't ring through", () => {
    expect(
      dndSilencesPush({
        silencesAlert: dndSilencingCalls,
        inActiveWorkspace: true,
        pathname: RING,
      }),
    ).toBe(true);
  });

  it("never applies this workspace's Do not disturb to another workspace's push", () => {
    expect(
      dndSilencesPush({
        silencesAlert: dndSilencingCalls,
        inActiveWorkspace: false,
        pathname: MESSAGE,
      }),
    ).toBe(false);
  });
});
