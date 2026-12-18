from playwright.sync_api import sync_playwright
from pathlib import Path
from contextlib import contextmanager

url='http://127.0.0.1:8764/'
@contextmanager
def launch(allow=True):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required'])
        context=browser.new_context(viewport={'width':1440,'height':900},permissions=['camera'] if allow else [])
        p=context.new_page()
        p.on('console',lambda m:print(m.type,m.text[:300],flush=True))
        p.on('pageerror',lambda e:print('ERROR',e,flush=True))
        p.on('request',lambda r: print('external!',r.url) if not r.url.startswith((url,'blob:','data:')) else None)
        try:
            yield p
        finally:
            browser.close()

if __name__=='__main__':
    with launch() as p:
        p.goto(url,wait_until='networkidle')
        print(p.locator('body').inner_text())
        p.screenshot(path='work/home.png')
        p.get_by_text('How it works').click()
        p.keyboard.press('Escape')
        p.get_by_text('Set up camera').click()
        p.wait_for_timeout(3000)
        print(p.locator('body').inner_text())
        p.screenshot(path='work/setup.png')
        print(p.evaluate('document.querySelector("#camera").srcObject?.getTracks().map(t=>t.label)'))
        if p.get_by_text('End session').is_visible():p.get_by_text('End session').click()
        print(p.locator('#camera').evaluate('(v)=>v.srcObject===null'))
