import argparse
import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Final

from voice_id.constants import EVAL_VOLUME_NAME
from voice_id.eval.config import (
    EMISSION_SCHEDULES,
    ENROLL_CHANNELS,
    RUNS_PREFIX,
    SYSTEMS,
    Mode,
    RunOptions,
    default_budget_usd,
    new_run_id,
)

ARTIFACTS_DIR: Final = Path(__file__).resolve().parents[3] / "artifacts"
FETCHED_FILES: Final = ("report.json", "report.md", "config.json")
RUN_ID_PATTERN: Final = re.compile(r"^[A-Za-z0-9._-]+$")


def run_id_argument(value: str) -> str:
    if not RUN_ID_PATTERN.fullmatch(value):
        raise argparse.ArgumentTypeError("run ids use letters, digits, dot, dash and underscore only")
    return value


def systems_argument(value: str) -> tuple[str, ...]:
    chosen = {part.strip().upper() for part in value.replace(",", " ").split()}
    if not chosen or not chosen <= set(SYSTEMS):
        raise argparse.ArgumentTypeError(f"choose from {', '.join(SYSTEMS)}")
    return tuple(system for system in SYSTEMS if system in chosen)


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m voice_id.eval")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="prepare data, run systems A, B and C, write the report")
    scope = run.add_mutually_exclusive_group(required=True)
    scope.add_argument("--smoke", action="store_true", help="ES2004 only (test ES2004c, ES2004d)")
    scope.add_argument("--full", action="store_true", help="ES2004, ES2014, IS1009, TS3003, TS3007, EN2002")
    run.add_argument("--budget-usd", type=float, help="abort when estimated spend passes this")
    run.add_argument("--run-id", type=run_id_argument)
    run.add_argument("--enroll-channel", choices=ENROLL_CHANNELS, default="headset")
    run.add_argument("--emission", choices=EMISSION_SCHEDULES, default="default", help="system A schedule")
    run.add_argument("--systems", type=systems_argument, default=SYSTEMS, help="for example A or A,B")
    rescore = commands.add_parser("rescore", help="rerun metrics and sweeps on cached outputs (CPU only)")
    rescore.add_argument("--run", type=run_id_argument, required=True)
    fetch = commands.add_parser("fetch", help="download report.json, report.md and config.json")
    fetch.add_argument("--run", type=run_id_argument, required=True)
    fetch.add_argument("--out", type=Path, default=ARTIFACTS_DIR)
    return parser.parse_args(argv)


def run_eval(arguments: argparse.Namespace) -> None:
    import modal

    from voice_id.eval.app import app, orchestrate

    mode: Mode = "smoke" if arguments.smoke else "full"
    budget = arguments.budget_usd if arguments.budget_usd is not None else default_budget_usd(mode)
    run_id = arguments.run_id or new_run_id(mode, datetime.now(UTC))
    options = RunOptions(arguments.enroll_channel, arguments.emission, arguments.systems)
    print(f"run {run_id}, budget ${budget:.2f}, options {json.dumps(options.to_json())}")
    with modal.enable_output(), app.run(detach=True):
        summary = orchestrate.remote(run_id, mode, budget, options.to_json())
    print(json.dumps(summary, indent=2))


def rescore_eval(arguments: argparse.Namespace) -> None:
    import modal

    from voice_id.eval.app import app, rescore

    with modal.enable_output(), app.run():
        print(json.dumps(rescore.remote(arguments.run), indent=2))


def fetch_run(arguments: argparse.Namespace) -> None:
    import modal

    volume = modal.Volume.from_name(EVAL_VOLUME_NAME)
    target = arguments.out / arguments.run
    target.mkdir(parents=True, exist_ok=True)
    for name in FETCHED_FILES:
        data = b"".join(volume.read_file(f"{RUNS_PREFIX}/{arguments.run}/{name}"))
        (target / name).write_bytes(data)
    print(target)


def main(argv: list[str] | None = None) -> None:
    arguments = parse_args(argv)
    match arguments.command:
        case "run":
            run_eval(arguments)
        case "rescore":
            rescore_eval(arguments)
        case "fetch":
            fetch_run(arguments)


if __name__ == "__main__":
    main()
