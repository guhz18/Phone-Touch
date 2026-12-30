// Run with Playwright and local Chrome. Motors are recorded test doubles.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=process.env.TOUCH_URL || pathToFileURL(path.resolve('dist/PhoneTouch.html')).href;
const ua='Mozilla/5.0 (Linux; Android 14; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36';
const errors=[];
fs.mkdirSync('.work',{recursive:true});
async function make(browser,mode,width=393,height=852) {
  const mobile=mode!=='preview';
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,
    ...(mobile ? {userAgent:ua} : {})});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text())});
  page.setDefaultTimeout(5000);
  await page.addInitScript(mode=>{
    window.motorLog=[];
    if (mode==='direct' || mode==='fallback') {
      window.PhoneTouchMotor={mode:()=>mode,
        stop:()=>motorLog.push(0),
        pulse:(ms,amplitude)=>motorLog.push({ms,amplitude}),
        wave:(data,step)=>motorLog.push({step,values:data.split(',').map(Number)})};
    } else if (mode==='web') {
      navigator.vibrate=pattern=>{motorLog.push(pattern);return true;};
    } else if (mode==='missing') {
      Object.defineProperty(navigator,'vibrate',{value:undefined});
    }
  },mode);
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#name').textContent==='玄武岩');
  await page.evaluate(()=>document.querySelector('#photo').decode());
  assert.equal(await page.locator('.tile').count(),8);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  return page;
}
async function swipe(page, mode) {
  const session=await page.context().newCDPSession(page);
  const {x,y,width,height}=await page.locator('#surface').boundingBox();
  const point=n=>({x:x+width*(.16+.65*n/28), y:y+height*(.47+.14*Math.sin(n/7))});
  await page.evaluate(()=>motorLog.length=0);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(0)]});
  for(let i=1;i<=28;i++) {
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(i)]});
    await page.waitForTimeout(9);
  }
  if (mode==='direct') await page.screenshot({path:'.work/trace.png'});
  assert.match(await page.locator('#readout').innerText(),/A \d+%.*Hz/);
  const n=await page.evaluate(()=>motorLog.length);
  await page.waitForTimeout(110);
  assert.equal(await page.evaluate(()=>motorLog.length),n);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const log=await page.evaluate(()=>motorLog);
  assert.equal(log.at(-1),0);
  assert(!(await page.locator('#surface').evaluate(el=>el.classList.contains('active'))));
  await session.detach();
  return log.filter(x=>x!==0);
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    for(const mode of ['web','direct','fallback']){
      const p=await make(browser,mode);
      if (mode==='web') {
        assert.match(await p.locator('#instruction').innerText(),/轻触/);
        await p.tap('#surface');
        await p.waitForTimeout(200);
        assert.match(await p.locator('#instruction').innerText(),/滑动/);
        assert((await p.evaluate(()=>motorLog)).some(n=>n>0));
      }
      if (mode==='direct') await p.screenshot({path:'.work/phone.png'});
      const log=await swipe(p,mode);
      assert(log.length>2);
      const values=mode==='web'?log.flat():log.flatMap(x=>x.values);
      assert(values.some(x=>x>0));
      if (mode==='direct') {
        assert(log.every(x=>x.step===5));
        assert(new Set(values).size>12);
      } else if(mode==='fallback') {
        assert(values.every(v=>v===0||v===255));
        assert(log.every(x=>x.step===10));
      } else {
        assert(log.every(a=>a.length%2===1));
      }
      console.log(mode,log.length,'packets,',new Set(values).size,'distinct output values');
      await p.tap('#enable');
      assert.equal((await swipe(p,'muted')).length,0);
      await p.tap('#enable');
      await p.tap('#info');
      await p.tap('#test');
      await p.waitForTimeout(240);
      assert.match(await p.locator('#test-result').innerText(),/两次/);
      await p.tap('#dismiss');
      await p.tap('#focus');
      assert.equal(await p.locator('#focus').getAttribute('aria-expanded'),'true');
      await p.tap('#focus');
      if (mode==='web') {
        await p.locator('#gain').fill('40');
        assert.equal(await p.locator('#amount').innerText(),'40%');
        await p.reload();await p.waitForSelector('#name');
        assert.equal(await p.locator('#gain').inputValue(),'40');
        for (const tile of await p.locator('.tile').all()){
          const name=await tile.locator('.label').innerText();
          await tile.tap();
          await p.waitForFunction(n=>document.querySelector('#name').textContent===n,name);
          await p.evaluate(()=>document.querySelector('#photo').decode());
        }
        await p.tap('#import');
        const chooser=p.waitForEvent('filechooser');
        await p.tap('#select');
        await (await chooser).setFiles('assets/velvet.height.webp');
        await p.waitForFunction(()=>document.querySelector('#name').textContent==='自定义');
        assert.equal(await p.locator('.tile').count(),9);
        await p.tap('#import');await p.tap('#forget');
        assert.equal(await p.locator('.tile').count(),8);
      }
      await p.close();
    }
    for (const [width,height] of [[320,568],[360,720],[412,915],[768,992],[1024,768],[1440,900]]) {
      const p=await make(browser,width>800?'preview':'missing',width,height);
      assert(await p.locator('#enable').evaluate(el=>el.classList.contains('preview')));
      if(width===1440) await p.screenshot({path:'.work/desktop.png'});
      await p.click('#info');
      assert(!(await p.locator('#test').isVisible()));
      await p.keyboard.press('Escape');
      assert(!(await p.locator('#shade').isVisible()));
      await p.close();
    }
    assert.deepEqual(errors,[]);
    console.log('All mobile, fallback, desktop, interaction and import checks passed.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e,errors);process.exitCode=1;});
