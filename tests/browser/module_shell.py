"""WI-005: native v3 migration, switch persistence and PWA/offline integration (synthetic only)."""
import functools, http.server, os, pathlib, socket, subprocess, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
EXEC=os.environ.get('CHROMIUM_EXECUTABLE') or None
SANDBOX=os.environ.get('PWA_TEST_ISOLATED_NO_SANDBOX')!='1'
NAME='study-hub-synthetic-diagnostics'
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-cache'); super().end_headers()

def snapshot(page):
    return page.evaluate("""async name=>await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,names=Array.from(db.objectStoreNames), tx=db.transaction(names);const result={version:db.version};for(const n of names){const q=tx.objectStore(n).getAll();q.onsuccess=()=>{result[n]=q.result}}tx.oncomplete=()=>{db.close();ok(result)};tx.onabort=()=>{db.close();no(tx.error)}}})""",NAME)

def ready(page): expect(page.get_by_test_id('worker-status')).to_have_text('Offline-Start bereit',timeout=20000)
def open_test(page):
    page.get_by_role('button',name='Testdatenbank prüfen und öffnen').click()
    expect(page.get_by_test_id('persistence-status')).to_contain_text('bereit (Version 3)')
def flag(page,enabled):
    expect(page.get_by_test_id('module-effective')).to_have_text('Testmodul aktiv' if enabled else 'Testmodul inaktiv')
def run():
  with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'apps/web/dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}/'
    def launch(): return pw.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),executable_path=EXEC,headless=True,chromium_sandbox=SANDBOX)
    try:
      ctx=launch(); a=ctx.pages[0]; a.goto(url); ready(a)
      # Actual v2 data, including stable pre-existing ids, before the v3 app opens it.
      a.evaluate("""async name=>await new Promise((ok,no)=>{const r=indexedDB.open(name,2);r.onupgradeneeded=()=>{r.result.createObjectStore('parents',{keyPath:'id'});r.result.createObjectStore('children',{keyPath:'id'}).createIndex('byParent','parentId');const t=r.transaction,now=new Date().toISOString(),id=crypto.randomUUID();t.objectStore('parents').add({id,createdAt:now,updatedAt:now,revision:1,label:'SYNTHETIC-PARENT'});t.objectStore('children').add({id:crypto.randomUUID(),createdAt:now,updatedAt:now,revision:1,parentId:id,label:'SYNTHETIC-CHILD'});};r.onsuccess=()=>{r.result.close();ok()};r.onerror=()=>no(r.error)})""",NAME)
      old=snapshot(a);assert old['version']==2
      a.get_by_role('button',name='Testdatenbank prüfen und öffnen').click()
      expect(a.get_by_text('Schema-Version 2 → 3',exact=False)).to_be_visible()
      a.get_by_role('button',name='Ablehnen').click(); assert snapshot(a)==old
      a.get_by_role('button',name='Testdatenbank prüfen und öffnen').click();a.get_by_role('button',name='Schema-Migration bestätigen').click()
      expect(a.get_by_test_id('persistence-status')).to_contain_text('bereit (Version 3)');flag(a,True)
      after=snapshot(a);assert after['version']==3 and after['moduleFlags']==[] and after['parents']==old['parents'] and after['children']==old['children']
      print('PASS AC2: explicit UI v2→v3 consent, refusal preserves exact old data',flush=True)
      a.get_by_role('button',name='Testmoduldaten anzeigen').click()
      expect(a.get_by_test_id('optional-records')).to_contain_text(old['children'][0]['id'])
      seen=[];a.on('request',lambda r:seen.append((r.method,r.url,r.post_data)))
      a.get_by_role('button',name='Testmodul deaktivieren').click();flag(a,False)
      expect(a.get_by_test_id('optional-module')).to_have_count(0)
      off=snapshot(a); assert off['parents']==old['parents'] and off['children']==old['children'] and len(off['moduleFlags'])==1 and off['moduleFlags'][0]['enabled'] is False
      assert not seen,seen; assert a.evaluate('localStorage.length')==0
      assert a.evaluate("async id=>{for(const n of await caches.keys()){const cache=await caches.open(n);for(const r of await cache.keys()){if((await (await cache.match(r)).text()).includes(id))return false}}return true}",off['moduleFlags'][0]['id'])
      assert a.evaluate("async()=> (await indexedDB.databases()).map(x=>x.name).every(name=>name==='study-hub-synthetic-diagnostics')")
      a.get_by_role('button',name='Synthetischen Testdatensatz speichern / laden').click();expect(a.get_by_test_id('synthetic-record')).to_contain_text(old['parents'][0]['id'])
      expect(a.get_by_text('Systemkern: immer aktiv')).to_be_visible();assert snapshot(a)==off
      ctx.set_offline(True);a.reload();ready(a);open_test(a);flag(a,False);assert snapshot(a)==off;ctx.close()
      ctx=launch();ctx.set_offline(True);a=ctx.pages[0];a.goto(url);ready(a);open_test(a);flag(a,False);assert snapshot(a)==off
      a.get_by_role('button',name='Testmodul aktivieren').click();flag(a,True);a.get_by_role('button',name='Testmoduldaten anzeigen').click()
      expect(a.get_by_test_id('optional-records')).to_contain_text(old['children'][0]['id'])
      on=snapshot(a);assert on['parents']==old['parents'] and on['children']==old['children'];assert on['moduleFlags'][0]['id']==off['moduleFlags'][0]['id'] and on['moduleFlags'][0]['revision']==off['moduleFlags'][0]['revision']+1
      print('PASS AC2/3: disable, offline reload, full browser restart, re-enable; exact data/relations retained; core usable; no network/cache/localStorage',flush=True)
      # Separate context: genuine quota error and visible fail-safe state, no default/reset.
      ctx.close();browser=pw.chromium.launch(executable_path=EXEC,chromium_sandbox=SANDBOX);ctx=browser.new_context()
      a=ctx.new_page();a.goto(url);ready(a);open_test(a);flag(a,True)
      old=snapshot(a);assert old['moduleFlags']==[]
      cdp=ctx.new_cdp_session(a);cdp.send('Storage.overrideQuotaForOrigin',{'origin':a.evaluate('location.origin'),'quotaSize':1})
      a.get_by_role('button',name='Testmodul deaktivieren').click()
      expect(a.get_by_test_id('module-status')).to_contain_text('Speicherplatz')
      expect(a.get_by_test_id('optional-module')).to_have_count(0)
      assert snapshot(a)==old
      cdp.send('Storage.overrideQuotaForOrigin',{'origin':a.evaluate('location.origin'),'quotaSize':10*1024*1024})
      a.get_by_role('button',name='Modulstatus prüfen').click();flag(a,True)
      print('PASS AC3: native quota error visible, unknown state locks optional actions, no stored change',flush=True)
      # QA-WI005-01: failure originating in the core must invalidate the module too.
      old=snapshot(a);assert old['parents']==[] and old['children']==[]
      cdp.send('Storage.overrideQuotaForOrigin',{'origin':a.evaluate('location.origin'),'quotaSize':1})
      a.get_by_role('button',name='Synthetischen Testdatensatz speichern / laden').click()
      expect(a.get_by_test_id('persistence-status')).to_contain_text('Speicherplatz')
      expect(a.get_by_test_id('module-effective')).to_contain_text('Zustand unbekannt',timeout=2000)
      expect(a.get_by_test_id('optional-module')).to_have_count(0)
      expect(a.get_by_role('button',name='Testmodul deaktivieren')).to_have_count(0)
      expect(a.get_by_text('Systemkern: immer aktiv')).to_be_visible()
      assert snapshot(a)==old
      cdp.send('Storage.overrideQuotaForOrigin',{'origin':a.evaluate('location.origin'),'quotaSize':10*1024*1024})
      a.get_by_role('button',name='Synthetischen Testdatensatz speichern / laden').click()
      expect(a.get_by_test_id('synthetic-record')).to_be_visible()
      expect(a.get_by_test_id('module-effective')).to_contain_text('Zustand unbekannt')
      open_test(a)
      expect(a.get_by_test_id('module-status')).to_have_text('Speicherfehler im Systemkern. Modulstatus erneut prüfen.')
      expect(a.get_by_role('button',name='Modulstatus prüfen')).to_be_enabled()
      expect(a.get_by_test_id('module-effective')).to_contain_text('Zustand unbekannt')
      expect(a.get_by_test_id('optional-module')).to_have_count(0)
      a.get_by_role('button',name='Modulstatus prüfen').click();flag(a,True)
      print('PASS QA-WI005-01: core quota failure invalidates optional module until explicit refresh',flush=True)
      # UI-to-UI cross-tab invalidation: no flag or payload broadcast.
      b=ctx.new_page();b.goto(url);ready(b);open_test(b);flag(b,True)
      a.get_by_role('button',name='Modulstatus prüfen').click();flag(a,True)
      b.get_by_role('button',name='Modulstatus prüfen').click();flag(b,True)
      b.get_by_role('button',name='Testmodul deaktivieren').click();flag(b,False)
      expect(a.get_by_test_id('module-effective')).to_contain_text('Zustand unbekannt')
      expect(a.get_by_test_id('optional-module')).to_have_count(0)
      a.get_by_role('button',name='Modulstatus prüfen').click();flag(a,False)
      print('PASS AC3: same-origin tab notification invalidates obsolete UI; explicit reload sees confirmed flags',flush=True)
      ctx.close();browser.close()
    finally: server.shutdown();server.server_close()
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    url=f'http://127.0.0.1:{port}/tests/browser/module_shell.html'
    srv=subprocess.Popen([str(ROOT/'node_modules/.bin/vite'),'--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
      for _ in range(100):
        try:
          with urllib.request.urlopen(url,timeout=1):break
        except OSError:time.sleep(.1)
      else:raise RuntimeError('Test server unavailable')
      browser=pw.chromium.launch(executable_path=EXEC,chromium_sandbox=SANDBOX);ctx=browser.new_context();a,b=ctx.new_page(),ctx.new_page()
      for p in (a,b):p.goto(url);p.wait_for_function('!!window.moduleTest')
      def call(p,m,*args):return p.evaluate('async ([m,args])=>await moduleTest[m](...args)',[m,args])
      def err(result,code):assert result=={'ok':False,'code':code},result
      for ver in (1,2):
        name=f'synthetic-migrate-v{ver}';rows=call(a,'seed',name,ver);before=call(a,'snapshot',name);call(a,'close',name)
        err(call(a,'open',name,3),'consent-required');assert call(a,'inspect',name)['version']==ver
        if ver==2:err(call(a,'badMigration',name),'integrity');assert call(a,'inspect',name)['version']==2
        call(b,'rawOpen',name);err(call(a,'open',name,3,{'from':ver,'to':3}),'blocked');call(b,'close',name)
        assert call(a,'open',name,3,{'from':ver,'to':3})=={'ok':True,'value':3}
        original=call(a,'snapshot',name);assert original=={**before,'moduleFlags':[]};call(a,'close',name);err(call(a,'open',name,ver),'future-version')
      name='synthetic-toggle';call(a,'seed',name,3);call(b,'open',name,3);before=call(a,'snapshot',name)
      for id in ('core','unknown','roadmap','exams'):err(call(a,'toggle',name,id,False,None),'integrity')
      assert call(a,'snapshot',name)==before
      assert call(a,'addFlag',name,'unknown-future',True)['ok'];unknown=call(a,'snapshot',name)['moduleFlags'][0]
      err(call(a,'addFlag',name,'unknown-future',True),'duplicate');err(call(a,'addFlag',name,'broken','false'),'integrity')
      a.evaluate('(args)=>{window.first=moduleTest.toggle(...args)}',[name,'synthetic-demo',False,None])
      second=call(b,'toggle',name,'synthetic-demo',False,None);first=a.evaluate('window.first');assert sorted([first['ok'],second['ok']])==[False,True];assert (first if not first['ok'] else second)['code'] in ('duplicate','conflict')
      off=call(a,'snapshot',name);assert off['parents']==before['parents'] and off['children']==before['children'] and unknown in off['moduleFlags']
      err(call(b,'read',name),'conflict');stale=call(a,'state',name)['flag'];assert call(b,'toggle',name,'synthetic-demo',True,stale)['ok'];err(call(a,'toggle',name,'synthetic-demo',False,stale),'conflict')
      assert call(a,'read',name)['value']=={'parents':before['parents'],'children':before['children']}
      print('PASS AC1/2/3: direct inactive action; unknown/core/not available ignored; invalid flag rollback; duplicate add/conflict; v1/v2→v3 blocked and rollback; exact data unchanged',flush=True)
      ctx.close();browser.close()
    finally:srv.terminate();srv.wait(timeout=10)
if __name__=='__main__':run()
