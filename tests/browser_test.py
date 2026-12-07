from playwright.sync_api import sync_playwright
import subprocess,time
server=subprocess.Popen(['python','-m','http.server','8877'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(.5)
 with sync_playwright() as p:
  b=p.chromium.launch(args=['--no-sandbox'])
  page=b.new_page(viewport={'width':390,'height':844})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('http://localhost:8877/')
  page.get_by_role('button',name='가상 데이터로 체험하기').click()
  page.get_by_role('button',name='▤ 일정').click()
  page.get_by_role('button',name='+ 추가').click()
  page.locator('[name=title]').fill('테스트 일정')
  page.locator('[name=address]').fill('Test address')
  page.get_by_role('button',name='저장',exact=True).click()
  assert page.get_by_role('heading',name='테스트 일정').count()==1
  page.get_by_role('button',name='⌖ 지도').click()
  assert page.get_by_role('link',name='지도 열기').count()==1
  page.get_by_role('button',name='⌂ 홈').click()
  page.get_by_role('button',name='체크리스트').click()
  page.get_by_role('button',name='완료 체크').click()
  assert page.get_by_role('button',name='미완료').count()==1
  page.get_by_role('button',name='⌂ 홈').click()
  assert page.get_by_text('준비 완료 1 / 1').count()==1
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  page.screenshot(path='/tmp/family-trip-preview.png')
  page.evaluate('navigator.serviceWorker.ready')
  page.context.set_offline(True)
  page.reload()
  assert page.get_by_role('button',name='가상 데이터로 체험하기').count()==1
  assert not errors,errors
  print('PASS: mobile demo, create, map, checklist, responsive, offline app shell, JS errors=0')
  b.close()
finally:server.terminate()
