"""Runner tests only. These simulations do not establish browser coverage."""
import subprocess
import unittest
from unittest.mock import patch
import check_browser as runner


@patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": "", "ALLOW_SYSTEM_CHROME": "0", "CHROMIUM_EXECUTABLE": ""})
class RunnerTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(runner, "report"))

    @patch.dict("os.environ", {"ALLOW_SYSTEM_CHROME": "1"})
    @patch.object(runner.shutil, "which", return_value="/usr/bin/google-chrome")
    @patch.object(runner, "probe", side_effect=[RuntimeError, None])
    @patch.object(runner.subprocess, "run", return_value=subprocess.CompletedProcess([], 0))
    def test_system_browser_retry(self, run, probe, which):
        self.assertEqual(runner.main(), 0)
        self.assertEqual(probe.call_count, 2)
        self.assertEqual(runner.os.environ["CHROMIUM_EXECUTABLE"], which.return_value)
        self.assertEqual(run.call_count, 4)

    @patch.object(runner, "report")
    @patch.object(runner.subprocess, "run")
    @patch.object(runner, "probe", side_effect=RuntimeError)
    def test_missing_browser(self, probe, run, report):
        self.assertEqual(runner.main(), 2)
        run.assert_not_called()
        for name in runner.SUITES:
            report.assert_any_call(f"- {name} NOT RUN")

    @patch.object(runner, "probe")
    @patch.object(runner.subprocess, "run")
    def test_continue_after_failure_and_timeout(self, run, probe):
        ok = subprocess.CompletedProcess([], 0)
        run.side_effect = [subprocess.CompletedProcess([], 1), ok,
                           subprocess.TimeoutExpired([], 240), ok]
        self.assertEqual(runner.main(), 1)
        self.assertEqual(run.call_count, 4)

    @patch.object(runner, "probe")
    @patch.object(runner.subprocess, "run", return_value=subprocess.CompletedProcess([], 0))
    def test_all_successful(self, run, probe):
        self.assertEqual(runner.main(), 0)
        self.assertEqual(run.call_count, 4)


if __name__ == "__main__":
    unittest.main()
