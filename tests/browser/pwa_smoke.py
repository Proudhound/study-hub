"""Optional local Chromium verification; only synthetic fixtures in temporary storage."""
import functools
import http.server
import os
import pathlib
import re
import shutil
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright

SRC = pathlib.Path(__file__).resolve().parents[2] / 'apps/web/dist'
EXECUTABLE = os.environ.get('CHROMIUM_EXECUTABLE') or None
SANDBOX = os.environ.get('PWA_TEST_ISOLATED_NO_SANDBOX') != '1'
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; "
    "connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; "
    "base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
)


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Content-Security-Policy', CSP)
        super().end_headers()

    def log_message(self, *_):
        pass


def ready(page):
    expect(page.get_by_test_id('worker-status')).to_have_text('Offline-Start bereit', timeout=20000)


def check_for_update(page):
    page.get_by_role('button', name='Nach Updates suchen').click()


def activate(page):
    page.get_by_role('button', name='Update übernehmen').click()


def run():
    with tempfile.TemporaryDirectory() as td:
        root = pathlib.Path(td) / 'web'
        shutil.copytree(SRC, root)
        serve = functools.partial(Handler, directory=str(root))
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), serve)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
        sw = root / 'sw.js'
        initial = sw.read_text()
        profile = pathlib.Path(td) / 'profile'

        def rewrite(version, broken=False):
            code = re.sub(r'const VERSION = "[^"]+";', f'const VERSION = "{version}";', initial)
            if broken:
                code = code.replace('const ASSETS = [', 'const ASSETS = ["/missing-synthetic-asset.js",')
            sw.write_text(code)

        try:
            with sync_playwright() as pw:
                def launch():
                    return pw.chromium.launch_persistent_context(
                        str(profile), executable_path=EXECUTABLE, headless=True,
                        chromium_sandbox=SANDBOX, viewport={'width': 390, 'height': 844},
                    )

                ctx = launch()
                page = ctx.pages[0]
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(url)
                ready(page)
                print('Initial install and CSP: PASS', flush=True)
                page.evaluate("""async () => {
                  await caches.open('synthetic-other-app');
                  await new Promise((ok, fail) => {
                    const r = indexedDB.open('synthetic-unrelated', 1);
                    r.onupgradeneeded = () => r.result.createObjectStore('records');
                    r.onerror = fail;
                    r.onsuccess = () => {
                      const t = r.result.transaction('records', 'readwrite');
                      t.objectStore('records').put('preserved', 'test');
                      t.oncomplete = () => { r.result.close(); ok(); };
                      t.onerror = fail;
                    };
                  });
                }""")
                ctx.set_offline(True)
                page.reload()
                ready(page)
                expect(page.get_by_test_id('network-status')).to_have_text('Offline')
                print('Offline reload: PASS', flush=True)
                ctx.set_offline(False)

                page2 = ctx.new_page()
                page2.goto(url)
                ready(page2)
                rewrite('synthetic-update-v2')
                check_for_update(page)
                expect(page.get_by_role('button', name='Update übernehmen')).to_be_visible(timeout=20000)
                assert page.evaluate('navigator.serviceWorker.getRegistration().then(r => Boolean(r.waiting))')
                activate(page)
                expect(page.get_by_text('Update nicht übernommen.', exact=False)).to_be_visible(timeout=15000)
                print('Update waits + multi-tab guard: PASS', flush=True)
                page2.close()
                activate(page)
                ready(page)
                page.wait_for_function("""caches.keys().then(keys =>
                  keys.includes('study-hub-app-shell-v1-synthetic-update-v2') &&
                  keys.filter(k => k.startsWith('study-hub-app-shell-v1-')).length === 1)""", timeout=20000)
                assert 'synthetic-other-app' in page.evaluate('caches.keys()')
                assert page.evaluate("""new Promise(ok => {
                  const r = indexedDB.open('synthetic-unrelated', 1);
                  r.onsuccess = () => {
                    const q = r.result.transaction('records').objectStore('records').get('test');
                    q.onsuccess = () => { r.result.close(); ok(q.result); };
                  };
                })""") == 'preserved'
                print('Explicit activation, isolated cache/DB intact: PASS', flush=True)

                rewrite('synthetic-broken-v3', broken=True)
                check_for_update(page)
                expect(page.get_by_text('Update konnte nicht installiert werden.', exact=False)).to_be_visible(timeout=20000)
                assert 'study-hub-app-shell-v1-synthetic-broken-v3' not in page.evaluate('caches.keys()')
                ctx.set_offline(True)
                page.reload()
                ready(page)
                print('Failed update preserves offline shell: PASS', flush=True)
                assert not errors, errors
                ctx.close()

                ctx = launch()
                ctx.set_offline(True)
                page = ctx.pages[0]
                page.goto(url)
                ready(page)
                print('Offline browser restart: PASS', flush=True)
                ctx.close()
        finally:
            server.shutdown()


if __name__ == '__main__':
    run()
