"""Real IndexedDB verification in isolated browser contexts; never uses Study Hub user data."""
import os
import pathlib
import socket
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]


def run():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    url = f'http://127.0.0.1:{port}/tests/browser/data_contract.html'
    server = subprocess.Popen([str(ROOT / 'node_modules/.bin/vite'), '--host', '127.0.0.1', '--port', str(port), '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                with urllib.request.urlopen(url, timeout=1):
                    break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError('Test server did not start')
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None, chromium_sandbox=os.environ.get('PWA_TEST_ISOLATED_NO_SANDBOX') != '1')
            context = browser.new_context()
            a, b = context.new_page(), context.new_page()
            for page in [a, b]:
                page.goto(url)
                page.wait_for_function('!!window.contractTest')
            def call(page, method, *args):
                return page.evaluate('async ([method, args]) => await window.contractTest[method](...args)', [method, args])
            def check_error(result, code):
                assert result == {'ok': False, 'code': code}, result
            def approval(old, new):
                return {'from': old, 'to': new}
            # AC-1: duplicate, immutable fields and stale concurrent writer/delete.
            name = 'synthetic-revisions'
            assert call(a, 'inspect', name) == {'kind': 'missing'}
            assert call(a, 'inspect', name) == {'kind': 'missing'}
            call(a, 'seed', name)
            before = call(a, 'snapshot', name)['parents'][0]
            assert call(b, 'open', name, 1) == 1
            check_error(call(a, 'duplicate', name), 'duplicate')
            a.evaluate("name => { window.pending = contractTest.change(name, 1, 'first'); }", name)
            second = call(b, 'change', name, 1, 'second')
            first = a.evaluate('window.pending')
            assert sorted([first['ok'], second['ok']]) == [False, True]
            check_error(first if not first['ok'] else second, 'conflict')
            check_error(call(b, 'change', name, 1, None), 'conflict')
            after = call(a, 'snapshot', name)['parents'][0]
            assert after['id'] == before['id'] and after['createdAt'] == before['createdAt']
            assert after['revision'] == 2 and after['updatedAt'] == '2026-01-02T00:00:00.000Z'
            call(a, 'close', name); call(b, 'close', name)
            print('PASS AC-1: IDs, timestamps, duplicate, concurrent revision and stale delete')
            # AC-2: consent, successful sequential upgrade including a skipped version.
            for version in [2, 3]:
                name = f'synthetic-upgrade-{version}'
                call(a, 'seed', name)
                before = call(a, 'snapshot', name)
                call(a, 'close', name)
                check_error(call(a, 'tryOpen', name, version), 'consent-required')
                check_error(call(a, 'tryOpen', name, version, approval(0, version)), 'version-changed')
                assert call(a, 'inspect', name)['version'] == 1
                assert call(a, 'open', name, version, approval(1, version)) == version
                after = call(a, 'snapshot', name)
                assert after['parents'] == before['parents']
                assert after['children'] == [{**before['children'][0], 'migrated': True}]
                if version == 3:
                    assert after['meta'] == [{'key': 'synthetic-marker', 'value': 3}]
                call(a, 'close', name)
                check_error(call(a, 'tryOpen', name, 1), 'future-version')
            print('PASS AC-2: v1→v2, v1→v3, data and references preserved, consent required')
            # AC-3: failed/invalid transaction leaves old schema, data and references unchanged.
            for mode, code in [('bad-reference', 'integrity'), ('throw', 'storage'), ('missing-step', 'integrity')]:
                name = f'synthetic-{mode}'
                call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
                check_error(call(a, 'tryOpen', name, 2, approval(1, 2), mode), code)
                assert call(a, 'open', name, 1) == 1
                assert call(a, 'snapshot', name) == before
                call(a, 'close', name)
            name = 'synthetic-cancel'
            call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
            check_error(call(a, 'cancelled', name), 'cancelled')
            check_error(call(a, 'cancelDuringUpgrade', name), 'cancelled')
            assert call(a, 'open', name, 1) == 1
            assert call(a, 'snapshot', name) == before
            call(a, 'close', name)
            assert call(a, 'inspect', name)['version'] == 1
            check_error(call(a, 'race', name), 'version-changed')
            assert call(a, 'inspect', name)['version'] == 2
            print('PASS AC-3: rollback, invalid reference, missing step, future version, cancellation, stale approval race')
            # QA-01 / R-01 / R-02: legal native request ordering must not skip validation.
            failures = []
            name = 'synthetic-unordered-invalid-migration'
            call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
            rejected = call(a, 'tryOpen', name, 2, approval(1, 2), 'unordered-migration-invalid')
            actual_version = call(a, 'inspect', name)['version']
            call(a, 'raw', name); after = call(a, 'snapshot', name); call(a, 'close', name)
            if rejected != {'ok': False, 'code': 'integrity'} or actual_version != 1 or after != before:
                failures.append(f'R-01: migration must reject and preserve old schema and records; got {rejected}, version {actual_version}, unchanged={after == before}')
            name = 'synthetic-unordered-invalid-open'
            call(a, 'seed', name); call(a, 'invalidateFixture', name); before = call(a, 'snapshot', name); call(a, 'close', name)
            rejected = call(a, 'tryOpen', name, 1, None, 'unordered-validation')
            call(a, 'close', name)
            call(a, 'raw', name); after = call(a, 'snapshot', name); call(a, 'close', name)
            if rejected != {'ok': False, 'code': 'integrity'} or after != before:
                failures.append(f'R-02: opening must reject invalid records without mutation; got {rejected}, unchanged={after == before}')
            assert not failures, '\n'.join(failures)
            print('PASS QA-01/R-01/R-02: unordered requests cannot bypass migration or readonly validation')
            # Positive counterpart: legitimate out-of-order requests still complete all steps.
            for version in [2, 3]:
                name = f'synthetic-unordered-valid-{version}'
                call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
                assert call(a, 'open', name, version, approval(1, version), 'unordered-migration-valid') == version
                after = call(a, 'snapshot', name)
                assert after['parents'] == before['parents']
                assert after['children'] == [{**before['children'][0], 'migrated': True}]
                if version == 3:
                    assert after['meta'] == [{'key': 'synthetic-marker', 'value': 3}]
                call(a, 'close', name)
                assert call(a, 'open', name, version, None, 'unordered-validation') == version
                call(a, 'close', name)
            print('PASS QA-01 positive: unordered valid migrations v1→v2/v3 and readonly open')
            # Driver boundaries: native event suppression/error, wrong request shape, and cursor reuse.
            for mode, code in [('suppressed-request-event', 'integrity'), ('completed-request-error', 'duplicate'), ('native-request-error', 'duplicate'), ('nonnative-request', 'integrity')]:
                name = f'synthetic-{mode}'
                call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
                check_error(call(a, 'tryOpen', name, 2, approval(1, 2), mode), code)
                assert call(a, 'open', name, 1) == 1
                assert call(a, 'snapshot', name) == before
                call(a, 'close', name)
            name = 'synthetic-unordered-initial-invalid'
            check_error(call(a, 'tryOpen', name, 1, None, 'unordered-initial-invalid'), 'integrity')
            assert call(a, 'inspect', name) == {'kind': 'missing'}
            name = 'synthetic-cursor-migration'
            call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
            assert call(a, 'open', name, 2, approval(1, 2), 'cursor-migration') == 2
            after = call(a, 'snapshot', name)
            assert after['parents'] == before['parents']
            assert after['children'] == [{**before['children'][0], 'migrated': True}]
            call(a, 'close', name)
            print('PASS QA-01 lifecycle edges: request error/event, native request enforcement, initial rollback, cursor reuse')
            # AC-4: uncooperative tab produces blocked status and the queued request must never migrate later.
            name = 'synthetic-blocked'
            call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
            call(b, 'raw', name)
            check_error(call(a, 'tryOpen', name, 2, approval(1, 2)), 'blocked')
            call(b, 'close', name)
            assert call(a, 'open', name, 1) == 1
            assert call(a, 'snapshot', name) == before
            # Cooperative old tab closes and has no subsequent writable transactions.
            call(a, 'close', name); call(b, 'open', name, 1)
            assert call(a, 'open', name, 2, approval(1, 2)) == 2
            assert b.evaluate('contractTest.notices.includes(2)')
            check_error(call(b, 'change', name, 1, 'stale'), 'storage')
            call(a, 'close', name); call(b, 'close', name)
            print('PASS AC-4: blocked, cancelled queued request, cooperative versionchange, old tab cannot write')
            context.close()
            # Fresh isolated origin storage; real Chromium quota pressure, not an injected exception.
            context = browser.new_context()
            a = context.new_page()
            a.goto(url); a.wait_for_function('!!window.contractTest')
            cdp = context.new_cdp_session(a)
            cdp.send('Storage.overrideQuotaForOrigin', {'origin': a.evaluate('location.origin'), 'quotaSize': 2 * 1024 * 1024})
            name = 'synthetic-native-quota-error'
            call(a, 'seed', name); before = call(a, 'snapshot', name); call(a, 'close', name)
            check_error(call(a, 'tryOpen', name, 2, approval(1, 2), 'native-quota-error'), 'quota')
            assert call(a, 'open', name, 1) == 1
            assert call(a, 'snapshot', name) == before
            call(a, 'close', name)
            print('PASS QA-02: natural quota/constraint errors classified; original data and schema preserved')
            context.close(); browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == '__main__':
    run()
