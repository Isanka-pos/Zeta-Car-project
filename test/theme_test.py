# Theme switching, persistence and contrast. Run: python3 test/theme_test.py
import pathlib
from playwright.sync_api import sync_playwright
html=(pathlib.Path(__file__).parent.parent/'webapp/index.html').read_text()
def h(r):
    u=r.request.url
    if u=='http://z/': return r.fulfill(body=html,content_type='text/html')
    if not u.startswith('http://z/'): return r.abort()
    r.fulfill(json={'prefs':{'mode':'auto'},'models':[],'history':[]} if 'engine' in u else [])
def lum(c):
    v=[int(c[i:i+2],16)/255 for i in (1,3,5)]
    v=[x/12.92 if x<=.03928 else ((x+.055)/1.055)**2.4 for x in v]
    return .2126*v[0]+.7152*v[1]+.0722*v[2]
def ratio(a,b):
    x,y=sorted((lum(a),lum(b)),reverse=True); return (x+.05)/(y+.05)
with sync_playwright() as p:
    g=p.chromium.launch().new_page(viewport={'width':390,'height':780}); errs=[]
    g.on('pageerror',lambda e:errs.append(str(e))); g.route('**/*',h); g.goto('http://z/')
    for t in ('dark','midnight','purple','ocean'):
        g.click('#launch'); g.click('#menu'); g.select_option('#theme',t); g.reload()
        assert g.evaluate('document.documentElement.dataset.theme')==t
        css=lambda n:g.evaluate(f"getComputedStyle(document.documentElement).getPropertyValue('--{n}').trim()")
        low=min(ratio(css(f),css(k)) for f in ('ink','dim') for k in ('bg','bg2','surface'))
        stops=__import__('re').findall('#[0-9a-f]{6}',css('grad')); white=min(ratio('#ffffff',c) for c in stops)
        assert low>=4.5 and white>=4.5,(t,low,white)
        g.click('#launch'); g.wait_for_timeout(700); g.screenshot(path=f'/tmp/{t}.png'); g.reload(); print(t,round(low,1),round(white,1))
    g.click('#launch'); g.click('#menu'); g.click('#apopen'); g.mouse.click(2,2); g.wait_for_timeout(400)
    assert g.locator('#ap[open]').count()==0 and not errs,errs
    print('dialog and console ok')
