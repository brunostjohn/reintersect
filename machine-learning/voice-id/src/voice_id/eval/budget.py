from dataclasses import dataclass

from voice_id.eval.config import DEEPGRAM_USD_PER_AUDIO_HOUR, L4_USD_PER_HOUR

SECONDS_PER_HOUR = 3_600.0


class BudgetExceeded(RuntimeError):
    pass


def gpu_usd(seconds: float) -> float:
    return seconds / SECONDS_PER_HOUR * L4_USD_PER_HOUR


def deepgram_usd(audio_seconds: float) -> float:
    return audio_seconds / SECONDS_PER_HOUR * DEEPGRAM_USD_PER_AUDIO_HOUR


@dataclass
class Budget:
    limit_usd: float
    gpu_seconds: float = 0.0
    deepgram_audio_seconds: float = 0.0
    reserved_deepgram_seconds: float = 0.0
    aborted_reason: str | None = None

    @property
    def spent_usd(self) -> float:
        return gpu_usd(self.gpu_seconds) + deepgram_usd(self.deepgram_audio_seconds)

    @property
    def committed_usd(self) -> float:
        pending = max(0.0, self.reserved_deepgram_seconds - self.deepgram_audio_seconds)
        return self.spent_usd + deepgram_usd(pending)

    @property
    def remaining_usd(self) -> float:
        return max(0.0, self.limit_usd - self.committed_usd)

    def require(self, estimate_usd: float, label: str) -> None:
        if self.committed_usd + estimate_usd > self.limit_usd:
            self._abort(f"{label} needs ~${estimate_usd:.2f}, ${self.remaining_usd:.2f} of ${self.limit_usd:.2f} left")

    def reserve_deepgram(self, audio_seconds: float) -> float:
        affordable = self.remaining_usd / DEEPGRAM_USD_PER_AUDIO_HOUR * SECONDS_PER_HOUR
        granted = min(audio_seconds, affordable)
        self.reserved_deepgram_seconds += granted
        return granted

    def charge_gpu(self, seconds: float) -> None:
        self.gpu_seconds += seconds
        self._check()

    def charge_deepgram(self, audio_seconds: float) -> None:
        self.deepgram_audio_seconds += audio_seconds
        self._check()

    def to_json(self) -> dict[str, object]:
        return {
            "limitUsd": self.limit_usd,
            "gpuSeconds": round(self.gpu_seconds, 1),
            "deepgramAudioSeconds": round(self.deepgram_audio_seconds, 1),
            "estimatedUsd": round(self.spent_usd, 4),
            "abortedReason": self.aborted_reason,
        }

    def _check(self) -> None:
        if self.spent_usd > self.limit_usd:
            self._abort(f"spent ${self.spent_usd:.2f} of ${self.limit_usd:.2f}")

    def _abort(self, reason: str) -> None:
        self.aborted_reason = reason
        raise BudgetExceeded(reason)
