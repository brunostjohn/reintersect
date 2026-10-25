from typing import Final

import numpy as np

from voice_id.eval.ami import Interval, RefSegment
from voice_id.eval.config import NIST_COLLARS_S

COMPONENTS: Final = {"false alarm": "falseAlarm", "missed detection": "missed", "confusion": "confusion"}


def collar_key(nist_collar_s: float) -> str:
    return f"collar{nist_collar_s:.2f}".replace(".", "_")


class DiarizationScorer:
    def __init__(self) -> None:
        from pyannote.metrics.diarization import DiarizationErrorRate, JaccardErrorRate

        self._metrics = {
            collar: (
                DiarizationErrorRate(collar=2 * collar, skip_overlap=False),
                JaccardErrorRate(collar=2 * collar, skip_overlap=False),
            )
            for collar in NIST_COLLARS_S
        }

    def add(
        self, meeting: str, reference: list[RefSegment], hypothesis: np.ndarray, uem: list[Interval]
    ) -> dict[str, dict[str, float]]:
        from pyannote.core import Annotation, Segment, Timeline

        ref = Annotation(uri=meeting)
        for track, segment in enumerate(reference):
            ref[Segment(segment.start_s, segment.end_s), track] = segment.speaker
        hyp = Annotation(uri=meeting)
        for track, (start, end, cluster) in enumerate(hypothesis):
            if end > start:
                hyp[Segment(float(start), float(end)), track] = f"cluster{int(cluster)}"
        scored = Timeline([Segment(start, end) for start, end in uem], uri=meeting)
        result = {}
        for collar, (der, jer) in self._metrics.items():
            detail = der(ref, hyp, uem=scored, detailed=True)
            total = detail["total"] or 1.0
            result[collar_key(collar)] = {
                "der": float(detail["diarization error rate"]),
                "jer": float(jer(ref, hyp, uem=scored)),
                **{name: float(detail[key]) / total for key, name in COMPONENTS.items()},
            }
        return result

    def pooled(self) -> dict[str, dict[str, float]]:
        result = {}
        for collar, (der, jer) in self._metrics.items():
            total = der.accumulated_.get("total", 0.0) or 1.0
            result[collar_key(collar)] = {
                "der": float(abs(der)),
                "jer": float(abs(jer)),
                **{name: float(der.accumulated_.get(key, 0.0)) / total for key, name in COMPONENTS.items()},
            }
        return result
