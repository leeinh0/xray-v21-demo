from playwright.sync_api import sync_playwright
import os,time
BASE=os.environ.get('XRAY_TEST_BASE','http://127.0.0.1:4173')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
 errors=[]
 def make(width,height):
  ctx=browser.new_context(viewport={'width':width,'height':height})
  page=ctx.new_page()
  page.on('pageerror',lambda e: errors.append(str(e)))
  return page
 def login(page,role,local):
  page.goto(BASE+'/auth.html?demo=1&role='+role)
  page.locator('#email').fill(local)
  page.locator('#password').fill('DemoXR2026!')
  page.locator('#loginForm button[type=submit]').click()
  page.wait_for_url('**/lms.html')
  page.get_by_text('건축법규',exact=True).wait_for()
 t=make(1440,900);s=make(390,844);z=make(390,844)
 login(t,'teacher','demo-teacher');login(s,'student','demo-student');login(z,'student','demo-student2')
 t.locator('.course-card').first.click();t.get_by_text('제10장 주차장법',exact=True).locator('..').locator('..').get_by_text('열기 →').click()
 t.get_by_role('button',name='QR 출석 시작').click()
 t.locator('#qrurl').wait_for()
 qr=t.locator('#qrurl').get_attribute('href')
 assert qr and 'qr=' in qr,qr
 s.goto(qr);s.locator('#graphWrap').wait_for(timeout=10000)
 t.locator('#graphWrap [data-node]').nth(1).click()
 t.locator('#graphWrap .xr-map-topic-list [data-node]').first.click()
 s.get_by_role('button',name='이해 안 됨',exact=True).wait_for(timeout=12000)
 s.locator('#comment').fill('주차장 기준이 궁금합니다')
 s.get_by_role('button',name='이해 안 됨',exact=True).click()
 t.get_by_text('주차장 기준이 궁금합니다',exact=True).wait_for(timeout=12000)
 t.get_by_role('button',name='QR 종료',exact=True).click()
 z.goto(t.url)
 z.get_by_role('button',name='지각 입장 신청').click()
 t.get_by_role('button',name='지각 승인',exact=True).wait_for(timeout=12000)
 t.get_by_role('button',name='지각 승인',exact=True).click()
 z.locator('#graphWrap').wait_for(timeout=12000)
 t.screenshot(path='xray-teacher-test.png',full_page=True);s.screenshot(path='xray-student-test.png',full_page=True)
 t.on('dialog',lambda d:d.accept())
 t.get_by_role('button',name='강의 종료',exact=True).click()
 s.get_by_text('복습 모드',exact=True).wait_for(timeout=12000)
 s.get_by_role('button',name='이해',exact=True).click()
 s.get_by_text('복습: 이해',exact=True).wait_for()
 print('PASS browser teacher + 2 separate student contexts: login, QR, graph, vote, late, finish, review')
 print('page errors:',errors)
 assert not errors
 assert s.evaluate('document.documentElement.scrollWidth <= innerWidth+2')
 browser.close()
