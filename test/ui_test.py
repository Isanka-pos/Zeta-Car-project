# Browser checks with a mocked API. Run: python3 test/ui_test.py (needs Playwright)
import pathlib
from playwright.sync_api import sync_playwright
html=(pathlib.Path(__file__).parent.parent/'webapp/index.html').read_text()
png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
reply={'id':'1','text':'Plain 😀\n  indented *it* **bold** `c` https://example.com.\n<img src=x onerror=alert(1)>\n```npm i```\n```py\nprint(1)\n```','files':[{'url':png,'name':'a.png'}]}
state={'fail':True}
def h(r):
    u=r.request.url
    if u=='http://z/': return r.fulfill(body=html,content_type='text/html')
    if not u.startswith('http://z/'): return r.abort()
    if u.endswith('/chat') and state['fail']: return r.fulfill(status=502,json={'error':'down'})
    r.fulfill(json=reply if u.endswith('/chat') else {'prefs':{'mode':'auto'},'models':[],'history':[]} if 'engine' in u else [])
with sync_playwright() as p:
    b=p.chromium.launch()
    for w in (320,360,375,390,414,480,768,1024,1280,1440):
        state['fail']=True; g=b.new_page(viewport={'width':w,'height':700}); errs=[]
        g.on('pageerror',lambda e:errs.append(str(e))); g.route('**/*',h); g.goto('http://z/'); g.click('#launch')
        t=g.locator('#text'); assert t.get_attribute('autocapitalize')=='sentences'
        assert g.locator('text=Ada news denna').count()
        g.click('.quick button[data-sel="Zeta"]'); assert g.evaluate('text.selectionStart===text.selectionEnd')
        t=g.locator('#text'); t.fill('හෙලෝ')
        t.dispatch_event('keydown',{'key':'Enter','isComposing':True}); assert g.locator('.m').count()==0
        g.click('#send'); g.wait_for_selector('text=Retry'); assert t.input_value()=='හෙලෝ'
        t.fill('my draft'); state['fail']=False; g.click('text=Retry'); g.wait_for_selector('text=Copy reply'); assert t.input_value()=='my draft'
        body=g.locator('.m').last.inner_text()
        for x in ('😀','  indented','<img src=x','npm i'): assert x in body,x
        assert g.locator('.m em').inner_text()=='it'
        assert g.locator('.m a[href="https://example.com"]').count()==1
        g.click('#log .m img'); assert g.locator('#pic[open]').count()==1; g.click('#pic button')
        assert not g.evaluate('document.documentElement.scrollWidth>innerWidth||log.scrollWidth>log.clientWidth'),w
        t.fill('zeta kiyala logo'); g.click('#send'); g.wait_for_selector('.m.u >> text=Zeta kiyala logo')
        assert g.locator('a[download="code.py"]').count()
        g.evaluate("chats=[{id:'9',title:'Write code for a JavaScript debounce function please'}];list()")
        assert g.evaluate("(b=>getComputedStyle(b).textOverflow=='ellipsis'&&b.offsetWidth<=b.parentElement.clientWidth)(document.querySelector('#list button'))")
        if w==1024: g.screenshot(path='/tmp/side.png')
        assert g.locator('#log .acts').count() and g.locator('.follow').count()==1
        g.locator('.uedit').last.click(); assert t.input_value()=='Zeta kiyala logo'
        g.set_input_files('#file',files=[{'name':'n.txt','mimeType':'text/plain','buffer':b'hello file'}]); g.wait_for_function("text.value.includes('hello file')")
        if w==360: g.wait_for_timeout(900); g.screenshot(path='/tmp/clean.png')
        assert not errs,errs
        print('ok',w); g.close()
    b.close()
