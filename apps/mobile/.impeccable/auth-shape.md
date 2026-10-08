# Native authentication and join-offer shape

Status: implementation direction within the existing native auth scaffold and approved mobile navigation.

## Job and outcome

Operate mode. A person signing in on a phone should reach their own workspace without losing an invitation or overlooking a claimed-domain workspace they can join. A failed email or code request should remain on the same editable form and state what can be retried.

## Sequence and choices

- Keep the current focused email → one-time code → profile → workspace sequence. An explicit invite takes precedence over a domain offer; a completed profile is required before accepting either.
- Show a claimed-domain offer before the regular workspace picker or app, even when the person already has an active workspace. Present the workspace name, verified email context and member count, followed by Join, Not now and Don't ask again.
- Join commits through the authenticated domain-join RPC, selects the accepted workspace and refreshes session and organization state before continuing. Don't ask again commits a server dismissal; Not now only snoozes the offer for this app session.
- Keep errors adjacent to the action. Retain typed email/code and the offer when a request fails, and allow retry. Busy states disable conflicting actions. Sign-out remains available from onboarding.

## States and boundaries

Distinguish loading, absent offer, available offer, joining, dismissing and terminal failure. Avoid flashing the app or picker before an offer lookup settles. Offline cached reading remains owned by the existing auth and Zero gates. Preserve the system keyboard, safe area, catalog copy, and native button touch targets; do not add a second navigation shell or a web handoff for domain joining.

The existing web auth endpoint and domain RPC own eligibility, membership and dismissal. Native captures offer presentation and snooze intent, plus acceptance after the authenticated workspace switch; the backend's membership event remains separate. Verify fresh OTP, explicit invite precedence, accept, snooze, dismissal, failure retry and account switch on the selected iOS Simulator.
