"""Compare repeated energy measurements, or record a command with Linux powercap."""

import argparse
import json
import math
from pathlib import Path
import statistics
import subprocess
import sys


def samples(data):
    if not isinstance(data, dict):
        raise ValueError("Expected an object containing workload, hardware, scope and joules")
    for key in ("workload", "hardware", "scope"):
        if not isinstance(data.get(key), str) or not data[key].strip():
            raise ValueError(f"Missing {key}")
    values = data.get("joules")
    if not isinstance(values, list) or len(values) < 3:
        raise ValueError("Provide at least three measurements per version")
    if not all(type(x) in (float, int) and math.isfinite(x) and x > 0 for x in values):
        raise ValueError("Joules must be positive, finite numbers")
    return values


def compare(baseline, candidate, limit, job):
    if not math.isfinite(limit) or limit < 0:
        raise ValueError("Use a finite, non-negative percentage limit")
    left, right = samples(baseline), samples(candidate)
    metadata = {}
    for key in ("workload", "hardware", "scope"):
        if baseline[key] != candidate[key]:
            raise ValueError(f"Cannot compare: different {key}")
        metadata[key] = baseline[key]

    def percent(value, reference):
        return round((value / reference - 1) * 100, 8)

    # Observed extremes, not a confidence interval. A noisy comparison can abstain.
    low = percent(min(right), max(left))
    high = percent(max(right), min(left))
    result = "inconclusive"
    if low > limit:
        result = "regression"
    elif high <= limit:
        result = "pass"
    old, new = statistics.median(left), statistics.median(right)
    return {
        "schema": "pipelinelens/1", "job": job, **metadata,
        "baselineJ": old, "candidateJ": new,
        "baselineCount": len(left), "candidateCount": len(right),
        "deltaPct": percent(new, old), "lowPct": low, "highPct": high,
        "limitPct": limit, "verdict": result,
    }


def measure(args):
    command = args.command
    if command and command[0] == "--":
        command = command[1:]
    if not command or args.count < 3:
        raise ValueError("Supply a command after -- and use at least three runs")
    sensor = args.zone / "energy_uj"
    results = []
    for _ in range(args.count):
        start = int(sensor.read_text())
        subprocess.run(command, check=True, stdout=sys.stderr)
        end = int(sensor.read_text())
        if end <= start:
            raise ValueError("Sensor did not increase or wrapped. Shorten the run or check the sensor.")
        results.append((end - start) / 1_000_000)
    return {"workload": args.workload, "hardware": args.hardware,
            "scope": (args.zone / "name").read_text().strip(), "joules": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    gate = modes.add_parser("compare", help="Compare two JSON samples")
    gate.add_argument("baseline", type=Path)
    gate.add_argument("candidate", type=Path)
    gate.add_argument("--limit", type=float, required=True, help="Maximum percentage increase")
    gate.add_argument("--job", required=True, help="Workflow job ID for the report")
    record = modes.add_parser("measure", help="Record energy from a readable powercap zone")
    record.add_argument("--zone", type=Path, required=True)
    record.add_argument("--workload", required=True)
    record.add_argument("--hardware", required=True)
    record.add_argument("--count", type=int, default=5)
    record.add_argument("command", nargs=argparse.REMAINDER)
    for mode in (gate, record):
        mode.add_argument("--out", type=Path)
    args = parser.parse_args()
    try:
        if args.mode == "compare":
            data = compare(json.loads(args.baseline.read_text(encoding="utf-8")),
                           json.loads(args.candidate.read_text(encoding="utf-8")),
                           args.limit, args.job)
        else:
            data = measure(args)
        payload = json.dumps(data, indent=2, allow_nan=False)
        if args.out:
            args.out.write_text(payload + "\n", encoding="utf-8")
        print(payload)
        return {"pass": 0, "regression": 1, "inconclusive": 2}.get(data.get("verdict"), 0)
    except (OSError, ValueError, OverflowError, subprocess.CalledProcessError) as exc:
        print(f"PipelineLens: {exc}", file=sys.stderr)
        return 3


if __name__ == "__main__":
    sys.exit(main())
