import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from tools.pipelinelens import compare


class EnergyTests(unittest.TestCase):
    def setUp(self):
        self.base = {"hardware": "one", "workload": "batch", "scope": "package", "joules": [10, 10, 10]}

    def test_threshold_and_noise(self):
        for values, result in [([11] * 3, "pass"), ([12] * 3, "regression"), ([10, 12, 12], "inconclusive")]:
            report = compare(self.base, dict(self.base, joules=values), 10, "test")
            self.assertEqual(report["verdict"], result)

    def test_refuse_bad_data(self):
        for change in [{"hardware": "two"}, {"scope": "DRAM"}, {"workload": "single"},
                       {"joules": [1, 2]}, {"joules": [True] * 3}, {"joules": [0] * 3},
                       {"joules": [float("nan")] * 3}]:
            with self.assertRaises(ValueError):
                compare(self.base, {**self.base, **change}, 10, "test")

    def test_cli_reports_regression_even_when_command_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "report.json"
            process = subprocess.run([sys.executable, "tools/pipelinelens.py", "compare",
                                      "examples/energy/baseline.json", "examples/energy/candidate.json",
                                      "--limit", "10", "--job", "test", "--out", str(output)], capture_output=True)
            self.assertEqual(process.returncode, 1)
            self.assertEqual(json.loads(output.read_text())["deltaPct"], 20)

    def test_counter_units(self):
        with tempfile.TemporaryDirectory() as temp:
            zone = Path(temp)
            (zone / "energy_uj").write_text("0")
            (zone / "name").write_text("package-0")
            command = "from pathlib import Path;import sys;p=Path(sys.argv[1]);p.write_text(str(int(p.read_text())+2000000))"
            process = subprocess.run([sys.executable, "tools/pipelinelens.py", "measure",
                                      "--zone", str(zone), "--hardware", "one", "--workload", "example",
                                      "--count", "3", "--", sys.executable, "-c", command,
                                      str(zone / "energy_uj")], capture_output=True, check=True)
            self.assertEqual(json.loads(process.stdout)["joules"], [2, 2, 2])
