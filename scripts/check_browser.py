"""Run from the subject repository after npm run check. No app data is logged."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

SUITES = ("module_shell", "local_persistence", "data_contract", "pwa_smoke")


def report(line):
    print(line, flush=True)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            print(line, file=output)


def probe():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_EXECUTABLE") or None,
            chromium_sandbox=os.getenv("PWA_TEST_ISOLATED_NO_SANDBOX") != "1",
        )
        report(f"Chromium {browser.version}")
        browser.close()


def main():
    if not __debug__ or os.environ.get("PYTHONOPTIMIZE"):
        report("NOT RUN — Python assertions must be enabled")
        return 2
    try:
        probe()
    except Exception as error:
        report(f"Browser preflight failed ({type(error).__name__})")
        chrome = shutil.which("google-chrome") if os.getenv("ALLOW_SYSTEM_CHROME") == "1" else None
        if chrome and not os.getenv("CHROMIUM_EXECUTABLE"):
            report("Retry with sandboxed system Chrome")
            os.environ["CHROMIUM_EXECUTABLE"] = chrome
            os.environ.pop("PWA_TEST_ISOLATED_NO_SANDBOX", None)
            return main()
        for name in SUITES:
            report(f"- {name} NOT RUN")
        return 2
    failed = False
    for name in SUITES:
        start = time.monotonic()
        path = Path("tests/browser") / f"{name}.py"
        try:
            result = subprocess.run([sys.executable, str(path)], timeout=240, check=False)
            status = "PASS" if result.returncode == 0 else "FAIL"
        except subprocess.TimeoutExpired:
            status = "FAIL (timeout)"
        failed |= status != "PASS"
        report(f"- {name} {status} ({time.monotonic() - start:.1f}s)")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
