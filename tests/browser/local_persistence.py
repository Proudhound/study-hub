"""WI-003: actual persistent browser profile/PWA and isolated native IndexedDB tests."""
import functools, http.server, os, pathlib, socket, subprocess, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
EXEC=os.environ.get('CHROMIUM_EXECUTABLE') or None
SANDBOX=os.environ.get('PWA_TEST_ISOLATED_NO_SANDBOX')!='1'
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-cache'); super().end_headers()

def run():
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'apps/web/dist')))
        threading.Thread(target=server.serve_forever,daemon=True).start(); url=f'http://127.0.0.1:{server.server_port}/'
        def launch(): return pw.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),executable_path=EXEC,headless=True,chromium_sandbox=SANDBOX)
        def ready(page): expect(page.get_by_test_id('worker-status')).to_have_text('Offline-Start bereit',timeout=20000)
        def open_test(page):
            page.get_by_role('button',name='Testdatenbank prüfen und öffnen').click()
            expect(page.get_by_test_id('persistence-status')).to_contain_text('bereit')
        try:
            ctx=launch(); a=ctx.pages[0]; a.goto(url); ready(a)
            seen=[]; a.on('request',lambda r: seen.append((r.method,r.url,r.post_data)))
            open_test(a); a.get_by_role('button',name='Synthetischen Testdatensatz speichern / laden').click()
            expect(a.get_by_test_id('synthetic-record')).to_contain_text('SYNTHETIC-WI003'); record=a.get_by_test_id('synthetic-record').inner_text()
            assert a.evaluate('localStorage.length')==0
            assert a.evaluate("async id=>{for(const n of await caches.keys()){const cache=await caches.open(n);for(const req of await cache.keys()){const text=await (await cache.match(req)).text();if(text.includes(id))return false;}}return true;}",record.split(' · ')[1])
            assert a.evaluate("async()=> (await indexedDB.databases()).map(x=>x.name).every(name=>name==='study-hub-synthetic-diagnostics')")
            assert not seen, seen
            print('PASS AC-4: no network or localStorage during synthetic writes; shell cache checked',flush=True)
            ctx.set_offline(True); a.reload(); ready(a); open_test(a); expect(a.get_by_test_id('synthetic-record')).to_have_text(record); ctx.close()
            ctx=launch(); ctx.set_offline(True); a=ctx.pages[0]; a.goto(url); ready(a); open_test(a); expect(a.get_by_test_id('synthetic-record')).to_have_text(record)
            print('PASS AC-1: exact metadata/payload after offline reload and full browser restart',flush=True)
            a.get_by_role('button',name='Persistenten Speicher anfragen').click(); expect(a.get_by_test_id('persist-result')).to_be_visible(); print('PASS AC-5: native persistence request, visible outcome and backup/profile notice',flush=True); ctx.close()
            # A separate synthetic profile exercises the user-facing migration gate and blocked UI.
            browser=pw.chromium.launch(executable_path=EXEC,chromium_sandbox=SANDBOX); ctx=browser.new_context(); a,b=ctx.new_page(),ctx.new_page()
            a.goto(url); b.goto(url)
            b.evaluate("""async()=>{await new Promise((ok,no)=>{const r=indexedDB.open('study-hub-synthetic-diagnostics',1);r.onupgradeneeded=()=>{r.result.createObjectStore('parents',{keyPath:'id'});r.result.createObjectStore('children',{keyPath:'id'});};r.onsuccess=()=>{window.held=r.result;ok()};r.onerror=()=>no(r.error);});}""")
            a.get_by_role('button',name='Testdatenbank prüfen und öffnen').click(); expect(a.get_by_role('button',name='Schema-Migration bestätigen')).to_be_visible()
            a.get_by_role('button',name='Ablehnen').click(); expect(a.get_by_test_id('persistence-status')).to_contain_text('abgelehnt')
            assert b.evaluate('window.held.version')==1
            a.get_by_role('button',name='Testdatenbank prüfen und öffnen').click(); a.get_by_role('button',name='Schema-Migration bestätigen').click(); expect(a.get_by_test_id('persistence-status')).to_contain_text('blockiert')
            a.get_by_role('button',name='Testdatenbank prüfen und öffnen').click(); a.get_by_role('button',name='Öffnung abbrechen').click(); expect(a.get_by_test_id('persistence-status')).to_contain_text('abgebrochen')
            b.evaluate('window.held.close()')
            a.get_by_role('button',name='Testdatenbank prüfen und öffnen').click(); expect(a.get_by_role('button',name='Schema-Migration bestätigen')).to_be_visible()
            a.get_by_role('button',name='Schema-Migration bestätigen').click(); expect(a.get_by_test_id('persistence-status')).to_contain_text('bereit')
            print('PASS AC-3 UI: explicit consent, decline, blocked, abort, fresh confirmation',flush=True);ctx.close();browser.close()
        finally: server.shutdown(); server.server_close()
        with socket.socket() as sock: sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
        url=f'http://127.0.0.1:{port}/tests/browser/local_persistence.html'
        srv=subprocess.Popen([str(ROOT/'node_modules/.bin/vite'),'--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    with urllib.request.urlopen(url,timeout=1): break
                except OSError: time.sleep(.1)
            else: raise RuntimeError('Test server unavailable')
            browser=pw.chromium.launch(executable_path=EXEC,chromium_sandbox=SANDBOX); ctx=browser.new_context(); a,b=ctx.new_page(),ctx.new_page()
            for page in [a,b]: page.goto(url); page.wait_for_function('!!window.persistenceTest')
            def call(page,method,*args): return page.evaluate('async ([method,args])=>await persistenceTest[method](...args)',[method,args])
            def error(result,code): assert result['ok'] is False and result['code']==code and result['message'],result
            name='synthetic-atomic'; rows=call(a,'seed',name); before=call(a,'snapshot',name)
            p,c=rows['parent'],rows['child']; update={'kind':'update','store':'parents','id':p['id'],'expectedRevision':1,'record':{**p,'label':'changed'}}
            error(call(a,'write',name,[update,{'kind':'delete','store':'parents','id':p['id'],'expectedRevision':2}]),'integrity')
            assert call(a,'snapshot',name)==before
            error(call(a,'write',name,[update,{'kind':'add','store':'children','record':c}]),'duplicate'); assert call(a,'snapshot',name)==before
            error(call(a,'write',name,[{'kind':'update','store':'children','id':c['id'],'expectedRevision':1,'record':{**c,'label':'changed'}}, {'kind':'update','store':'parents','id':p['id'],'expectedRevision':999,'record':p}]),'conflict'); assert call(a,'snapshot',name)==before
            assert call(b,'open',name)==2
            a.evaluate('(args)=>{window.pending=persistenceTest.write(...args)}',[name,[update]])
            second=call(b,'write',name,[update]); first=a.evaluate('window.pending'); assert sorted([first['ok'],second['ok']])==[False,True]
            error(first if not first['ok'] else second,'conflict'); error(call(b,'write',name,[{'kind':'delete','store':'parents','id':p['id'],'expectedRevision':1}]),'conflict')
            record=call(a,'read',name,'parents',p['id'])['value']; assert record['revision']==2 and record['createdAt']==p['createdAt'] and record['id']==p['id']
            assert call(a,'write',name,[{'kind':'delete','store':'children','id':c['id'],'expectedRevision':1},{'kind':'delete','store':'parents','id':p['id'],'expectedRevision':2}])['ok']; assert call(a,'snapshot',name)=={'parents':[],'children':[]}
            call(a,'close',name);call(b,'close',name);print('PASS AC-2: multi-store rollback, duplicate, stale and competing writes/deletes, successful atomic deletion',flush=True)
            name='synthetic-upgrade';call(a,'seed',name,1);before=call(a,'snapshot',name);call(a,'close',name)
            error(call(a,'tryOpen',name,2),'consent-required'); assert call(a,'inspect',name)['version']==1
            error(call(a,'invalidMigration',name),'integrity'); assert call(a,'inspect',name)['version']==1
            call(b,'rawOpen',name);error(call(a,'tryOpen',name,2,{'from':1,'to':2}),'blocked');error(call(a,'cancelOpen',name),'cancelled');call(b,'close',name)
            assert call(a,'open',name,1)==1 and call(a,'snapshot',name)==before;call(a,'close',name)
            call(b,'open',name,1); assert call(a,'open',name,2,{'from':1,'to':2})==2; assert call(a,'snapshot',name)==before
            error(call(b,'read',name,'parents',before['parents'][0]['id']),'version-changed');call(a,'close',name);call(b,'close',name);error(call(a,'tryOpen',name,1),'future-version');error(call(a,'unavailable'),'storage')
            ctx.close();ctx=browser.new_context();a=ctx.new_page();a.goto(url);a.wait_for_function('!!window.persistenceTest');cdp=ctx.new_cdp_session(a);cdp.send('Storage.overrideQuotaForOrigin',{'origin':a.evaluate('location.origin'),'quotaSize':2*1024*1024});name='synthetic-quota';call(a,'seed',name);before=call(a,'snapshot',name);error(call(a,'quota',name),'quota');assert call(a,'snapshot',name)==before
            print('PASS AC-3: native blocked/cancel/consent/upgrade/future/constraint/quota, simulated unavailable; unchanged data',flush=True)
            ctx.close();browser.close()
        finally: srv.terminate();srv.wait(timeout=10)
if __name__=='__main__': run()
