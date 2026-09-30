const crlf = (text: string) => text.replace(/\n/g, "\r\n");

export const GOOGLE_ACCEPTED_REPLY = crlf(`Delivered-To: calls@rsvp.reintersect.com
MIME-Version: 1.0
Date: Thu, 24 Sep 2026 10:15:00 +0000
Reply-To: Devin Park <devin.park@gmail.com>
Message-ID: <000000000000a1b2c3d4e5f6@google.com>
Subject: Accepted: Launch sync @ Thu Oct 1, 2026 3:30pm - 4:15pm (UTC) (devin.park@gmail.com)
From: Devin Park <devin.park@gmail.com>
To: calls@rsvp.reintersect.com
Content-Type: multipart/mixed; boundary="000000000000f1e2d3c4b5a6"

--000000000000f1e2d3c4b5a6
Content-Type: multipart/alternative; boundary="000000000000f1e2d3c4b5a5"

--000000000000f1e2d3c4b5a5
Content-Type: text/plain; charset="UTF-8"; format=flowed; delsp=yes

Devin Park has accepted this invitation.

--000000000000f1e2d3c4b5a5
Content-Type: text/html; charset="UTF-8"

<p>Devin Park has accepted this invitation.</p>

--000000000000f1e2d3c4b5a5
Content-Type: text/calendar; charset="UTF-8"; method=REPLY
Content-Transfer-Encoding: 7bit

BEGIN:VCALENDAR
PRODID:-//Google Inc//Google Calendar 70.9054//EN
VERSION:2.0
CALSCALE:GREGORIAN
METHOD:REPLY
BEGIN:VEVENT
DTSTART:20261001T153000Z
DTEND:20261001T161500Z
DTSTAMP:20260924T101500Z
ORGANIZER;CN=Reintersect:mailto:calls@rsvp.reintersect.com
UID:cmcall123@reintersect.com
ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=Devin P
 ark;X-NUM-GUESTS=0:mailto:Devin.Park@gmail.com
CREATED:20260923T120000Z
DESCRIPTION:Talk through the launch plan
LAST-MODIFIED:20260924T101500Z
LOCATION:https://app.reintersect.com/call/share?invite=token
SEQUENCE:0
STATUS:CONFIRMED
SUMMARY:Launch sync
TRANSP:OPAQUE
END:VEVENT
END:VCALENDAR

--000000000000f1e2d3c4b5a5--
--000000000000f1e2d3c4b5a6
Content-Type: application/ics; name="invite.ics"
Content-Disposition: attachment; filename="invite.ics"
Content-Transfer-Encoding: base64

QkVHSU46VkNBTEVOREFSDQpQUk9ESUQ6LS8vR29vZ2xlIEluYy8vR29vZ2xlIENhbGVuZGFyIDcw
LjkwNTQvL0VODQpWRVJTSU9OOjIuMA0KQ0FMU0NBTEU6R1JFR09SSUFODQpNRVRIT0Q6UkVQTFkN
CkJFR0lOOlZFVkVOVA0KRFRTVEFSVDoyMDI2MTAwMVQxNTMwMDBaDQpEVEVORDoyMDI2MTAwMVQx
NjE1MDBaDQpEVFNUQU1QOjIwMjYwOTI0VDEwMTUwMFoNCk9SR0FOSVpFUjtDTj1SZWludGVyc2Vj
dDptYWlsdG86Y2FsbHNAcnN2cC5yZWludGVyc2VjdC5jb20NClVJRDpjbWNhbGwxMjNAcmVpbnRl
cnNlY3QuY29tDQpBVFRFTkRFRTtDVVRZUEU9SU5ESVZJRFVBTDtST0xFPVJFUS1QQVJUSUNJUEFO
VDtQQVJUU1RBVD1BQ0NFUFRFRDtDTj1EZXZpbiBQDQogYXJrO1gtTlVNLUdVRVNUUz0wOm1haWx0
bzpEZXZpbi5QYXJrQGdtYWlsLmNvbQ0KQ1JFQVRFRDoyMDI2MDkyM1QxMjAwMDBaDQpERVNDUklQ
VElPTjpUYWxrIHRocm91Z2ggdGhlIGxhdW5jaCBwbGFuDQpMQVNULU1PRElGSUVEOjIwMjYwOTI0
VDEwMTUwMFoNCkxPQ0FUSU9OOmh0dHBzOi8vYXBwLnJlaW50ZXJzZWN0LmNvbS9jYWxsL3NoYXJl
P2ludml0ZT10b2tlbg0KU0VRVUVOQ0U6MA0KU1RBVFVTOkNPTkZJUk1FRA0KU1VNTUFSWTpMYXVu
Y2ggc3luYw0KVFJBTlNQOk9QQVFVRQ0KRU5EOlZFVkVOVA0KRU5EOlZDQUxFTkRBUg0K
--000000000000f1e2d3c4b5a6--
`);

export const APPLE_DECLINED_REPLY = crlf(`From: Sam Rivera <sam.rivera@icloud.com>
Content-Type: multipart/alternative;
	boundary="Apple-Mail=_5C1F7A0E-2B7D-4E8A-9C3D-1F2E3D4C5B6A"
Mime-Version: 1.0 (Mac OS X Mail 16.0)
Subject: Invitation: Launch sync (Declined)
Date: Thu, 24 Sep 2026 11:02:00 +0100
Message-Id: <8E4F2C1A-3B5D-4F6E-9A8B-7C6D5E4F3A2B@icloud.com>
To: Reintersect <calls@rsvp.reintersect.com>

--Apple-Mail=_5C1F7A0E-2B7D-4E8A-9C3D-1F2E3D4C5B6A
Content-Transfer-Encoding: 7bit
Content-Type: text/plain;
	charset=us-ascii

Sam Rivera has declined your event.

--Apple-Mail=_5C1F7A0E-2B7D-4E8A-9C3D-1F2E3D4C5B6A
Content-Transfer-Encoding: quoted-printable
Content-Type: text/calendar;
	charset=utf-8;
	method=REPLY;
	name=iCal-20260924-110200.ics
Content-Disposition: attachment;
	filename=iCal-20260924-110200.ics

BEGIN:VCALENDAR
METHOD:REPLY
PRODID:-//Apple Inc.//macOS 15.0//EN
VERSION:2.0
BEGIN:VEVENT
ATTENDEE;CN=3D"Sam Rivera";CUTYPE=3DINDIVIDUAL;EMAIL=3D"sam.rivera@icloud.com=
";PARTSTAT=3DDECLINED;ROLE=3DREQ-PARTICIPANT:mailto:sam.rivera@icloud.com
DTEND:20261001T161500Z
DTSTAMP:20260924T100200Z
DTSTART:20261001T153000Z
LAST-MODIFIED:20260924T100200Z
ORGANIZER;CN=3DReintersect:mailto:calls@rsvp.reintersect.com
SEQUENCE:0
SUMMARY:Launch sync
UID:cmcall456@reintersect.com
END:VEVENT
END:VCALENDAR

--Apple-Mail=_5C1F7A0E-2B7D-4E8A-9C3D-1F2E3D4C5B6A--
`);

export const PLAIN_MESSAGE = crlf(`From: Someone <someone@example.com>
To: calls@rsvp.reintersect.com
Subject: Quick question
Content-Type: text/plain; charset=utf-8

Can we move the call to Friday?
`);
