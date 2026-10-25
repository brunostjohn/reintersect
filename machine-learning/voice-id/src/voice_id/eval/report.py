from typing import Final

from voice_id.eval.der import collar_key

DEFINITIONS: Final = (
    "DER and JER: pyannote.metrics over the pyannote AMI only_words RTTMs and UEMs, overlap scored. "
    "Collar values are NIST half-widths (0.25 s here equals pyannote collar=0.5).",
    "Identification accuracy: share of enrolled reference speech time during which an active hypothesis "
    "cluster shows that speaker's name (accept decisions and locks only, suggestions do not count).",
    "Wrong-name rate: share of enrolled solo speech time during which an active cluster shows another name.",
    "Unknown false-accept rate: share of solo speech time of speakers not enrolled for that meeting "
    "(the held-out speaker plus anyone without enrollment) during which an active cluster shows any name.",
    "First-correct-name latency: seconds from a speaker's first reference speech to the first moment that "
    "speaker is speaking and shown with the correct name. Streaming systems use emission atMs in audio time.",
    "First suggest-or-better latency: the same, counting a cluster whose latest decision suggests or accepts "
    "the correct name (a person locked to another cluster is never suggested).",
    "Label flips per speaker per hour: changes of the shown name during each speaker's solo speech, "
    "divided by speaker count times meeting hours.",
    "Live numbers replay names as they were emitted; final numbers apply each cluster's last name to the "
    "whole meeting. System B is scored once after the meeting.",
)


DIAGNOSTIC_NOTES: Final = (
    "Times are seconds after the speaker's first reference speech, on the cluster that covers most of that "
    "speaker's solo speech. Emission is that cluster's first embedding, hint its first suggest-or-better decision "
    "for the speaker, accept the first time it shows the speaker's name, lock when the name locks. Scores are the "
    "matcher score (max of top-3 mean and centroid cosine) of the cluster's first three embeddings against the "
    "speaker and against the best other enrolled person; pooled values are medians over enrolled speakers.",
)


def percent(value: object) -> str:
    return "n/a" if value is None else f"{float(value) * 100:.1f}%"


def number(value: object, digits: int = 2) -> str:
    return "n/a" if value is None else f"{float(value):.{digits}f}"


def system_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    zero, quarter = collar_key(0.0), collar_key(0.25)
    rows = [
        "| System | DER c0 | DER c0.25 | JER c0 | JER c0.25 | ID acc | ID acc final | Wrong name | "
        "Unknown FA | Name latency p50/p90 s | Flips/spk/h | ACCEPT/MARGIN |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, report in systems.items():
        pooled = report["pooled"]
        diarization, identity = pooled["diarization"], pooled["id"]
        final = pooled.get("idFinal", identity)
        point = report["operatingPoint"]
        target = "" if point["meetsFalseAcceptTarget"] else " (FA target missed)"
        rows.append(
            f"| {name}: {report['label']} | {percent(diarization[zero]['der'])} | "
            f"{percent(diarization[quarter]['der'])} | {percent(diarization[zero]['jer'])} | "
            f"{percent(diarization[quarter]['jer'])} | {percent(identity['idAccuracy'])} | "
            f"{percent(final['idAccuracy'])} | {percent(identity['wrongNameRate'])} | "
            f"{percent(identity['falseAcceptRate'])} | {number(identity['firstCorrectNameMedianS'], 1)}/"
            f"{number(identity['firstCorrectNameP90S'], 1)} | {number(identity['flipsPerSpeakerHour'])} | "
            f"{point['accept']}/{point['margin']}{target} |"
        )
    return rows


def meeting_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    zero = collar_key(0.0)
    rows = ["| System | Meeting | DER c0 | ID acc | Unknown FA | Never named | Unknown speakers |"]
    rows.append("| --- | --- | --- | --- | --- | --- | --- |")
    for name, report in systems.items():
        for meeting, entry in report["perMeeting"].items():
            identity = entry["id"]
            rows.append(
                f"| {name} | {meeting} | {percent(entry['diarization'][zero]['der'])} | "
                f"{percent(identity['idAccuracy'])} | {percent(identity['falseAcceptRate'])} | "
                f"{identity['neverNamedSpeakers']} | {', '.join(entry['unknown'])} |"
            )
    return rows


def cap_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    rows = ["| System | K | ID acc | Unknown FA |", "| --- | --- | --- | --- |"]
    for name, report in systems.items():
        rows.extend(
            f"| {name} | {entry['cap']} | {percent(entry['idAccuracy'])} | {percent(entry['falseAcceptRate'])} |"
            for entry in report["capSweep"]
        )
    return rows


def accept_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    rows = [
        "| System | ACCEPT | MARGIN | ID acc | Unknown FA | Name p50 s | Suggest-or-better p50 s | Never named |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, report in systems.items():
        rows.extend(
            f"| {name} | {entry['accept']} | {entry['margin']} | {percent(entry['idAccuracy'])} | "
            f"{percent(entry['falseAcceptRate'])} | {number(entry['firstCorrectNameMedianS'], 1)} | "
            f"{number(entry['firstSuggestOrBetterMedianS'], 1)} | {entry['neverNamedSpeakers']} |"
            for entry in report["byAccept"]
        )
    return rows


def callout_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    rows = [
        "| System | MARGIN | ID acc | Wrong name | Unknown FA | Name p50/p90 s | Suggest-or-better p50/p90 s | "
        "Never named | Flips/spk/h |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, report in systems.items():
        entry = report["callout"]
        rows.append(
            f"| {name} | {entry['margin']} | {percent(entry['idAccuracy'])} | {percent(entry['wrongNameRate'])} | "
            f"{percent(entry['falseAcceptRate'])} | {number(entry['firstCorrectNameMedianS'], 1)}/"
            f"{number(entry['firstCorrectNameP90S'], 1)} | {number(entry['firstSuggestOrBetterMedianS'], 1)}/"
            f"{number(entry['firstSuggestOrBetterP90S'], 1)} | {entry['neverNamedSpeakers']} | "
            f"{number(entry['flipsPerSpeakerHour'])} |"
        )
    return rows


def scores(values: list[float]) -> str:
    return " / ".join(f"{value:.3f}" for value in values) or "n/a"


def diagnostic_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    rows = [
        "| System | Meeting | Speaker | Cluster | First speech s | Emission +s | Hint +s | Accept +s | Lock +s | "
        "Clean ms at accept | Correct score e1/e2/e3 | Best wrong e1/e2/e3 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, report in systems.items():
        if "diagnostics" not in report:
            continue
        for row in report["diagnostics"]["speakers"]:
            rows.append(
                f"| {name} | {row['meeting']} | {row['speaker']} | {row['cluster']} | "
                f"{number(row['firstSpeechS'], 1)} | "
                f"{number(row['toFirstEmissionS'], 1)} | {number(row['toFirstHintS'], 1)} | "
                f"{number(row['toFirstAcceptS'], 1)} | {number(row['toLockS'], 1)} | "
                f"{row['cleanMsAtFirstAccept'] or 'n/a'} | {scores(row['earlyCorrect'])} | "
                f"{scores(row['earlyBestWrong'])} |"
            )
    return rows


def diagnostic_pooled_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    rows = [
        "| System | Speakers | Emission p50 +s | Hint p50 +s | Accept p50 +s | Lock p50 +s | Clean ms at accept p50 | "
        "Never hint/accept/lock | e1 correct/wrong | e2 correct/wrong | e3 correct/wrong |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, report in systems.items():
        if "diagnostics" not in report:
            continue
        pooled = report["diagnostics"]["pooled"]
        never = pooled["never"]
        early = [pooled[f"emission{index}"] for index in (1, 2, 3)]
        rows.append(
            f"| {name} | {pooled['speakers']} | {number(pooled['toFirstEmissionS'], 1)} | "
            f"{number(pooled['toFirstHintS'], 1)} | {number(pooled['toFirstAcceptS'], 1)} | "
            f"{number(pooled['toLockS'], 1)} | {number(pooled['cleanMsAtFirstAccept'], 0)} | "
            f"{never['toFirstHintS']}/{never['toFirstAcceptS']}/{never['toLockS']} | "
            + " | ".join(f"{number(entry['correct'], 3)}/{number(entry['bestWrong'], 3)}" for entry in early)
            + " |"
        )
    return rows


def lock_rows(systems: dict[str, dict[str, object]]) -> list[str]:
    rows = [
        "| System | ACCEPT | MARGIN | Lock after | ID acc | Wrong name | Unknown FA | Name p50/p90 s | Flips/spk/h |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, report in systems.items():
        rows.extend(
            f"| {name} | {entry['accept']} | {entry['margin']} | {entry['lockAfter']} | "
            f"{percent(entry['idAccuracy'])} | "
            f"{percent(entry['wrongNameRate'])} | {percent(entry['falseAcceptRate'])} | "
            f"{number(entry['firstCorrectNameMedianS'], 1)}/{number(entry['firstCorrectNameP90S'], 1)} | "
            f"{number(entry['flipsPerSpeakerHour'])} |"
            for entry in report.get("lockExperiment", [])
        )
    return rows


def render_markdown(report: dict[str, object]) -> str:
    systems: dict[str, dict[str, object]] = report["systems"]
    budget = report["budget"]
    options = report["options"]
    lines = [
        f"# Voice ID eval {report['runId']}",
        "",
        f"Mode: {report['mode']}. Test meetings: {', '.join(report['testMeetings'])}.",
        f"Diarizer {report['models']['diarizer']}, embedder {report['models']['embedder']}.",
        f"Enrollment channel {options['enrollChannel']}, emission schedule {options['emission']}, "
        f"systems {', '.join(options['systems'])}.",
        f"Spend: ~${budget['estimatedUsd']:.2f} of ${budget['limitUsd']:.2f} "
        f"({budget['gpuSeconds']} GPU s, {budget['deepgramAudioSeconds']} Deepgram audio s).",
    ]
    if budget["abortedReason"]:
        lines.append(f"Aborted early: {budget['abortedReason']}.")
    lines += ["", "## Definitions", "", *[f"- {definition}" for definition in DEFINITIONS]]
    lines += ["", "## Pooled results", "", *system_rows(systems)]
    lines += ["", "## ACCEPT 0.60 (live, operating MARGIN)", "", *callout_rows(systems)]
    lines += ["", "## By ACCEPT (live, operating MARGIN)", "", *accept_rows(systems)]
    lines += ["", "## Latency diagnostics (ACCEPT 0.60, lock after 2)", "", *diagnostic_pooled_rows(systems)]
    lines += ["", *DIAGNOSTIC_NOTES, "", *diagnostic_rows(systems)]
    lines += ["", "## Lock after 1 vs 2 accepts (live)", "", *lock_rows(systems)]
    lines += ["", "## Per meeting", "", *meeting_rows(systems)]
    lines += ["", "## Enrollment cap sweep (redundancy eviction)", "", *cap_rows(systems)]
    lines += ["", "## Notes", "", *[f"- {note}" for note in report["notes"]], ""]
    return "\n".join(lines)
