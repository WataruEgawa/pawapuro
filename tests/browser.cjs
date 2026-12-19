// Optional end-to-end checks. Run against a local static server with Playwright.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');

const output=process.env.PAWAPURO_SCREENSHOTS;
if(output)mkdirSync(output,{recursive:true});

async function check(browser,width,height){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1.5,hasTouch:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',response=>{
    if(response.status()>=400)errors.push(response.status()+' '+response.url());
  });
  // Advance the real update loop in fixed steps so a slow CI host can still
  // test a timed release. Leave media playback and pointer events in real time.
  await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
  await page.goto(process.argv[2]||'http://127.0.0.1:8000/');
  const wide=width>height;
  const box=await page.locator('canvas').boundingBox();
  const tap=(x,y)=>page.touchscreen.tap(box.x+x*box.width/(wide?960:420),box.y+y*box.height/(wide?540:760));
  const render=async(name,steps=1)=>{
    await page.evaluate(async count=>{
      for(let i=0;i<count;i++){tNow+=1/60;update(1/60);}
      await Promise.all(Object.values(ART).map(im=>im.decode()));
      draw();
    },steps);
    if(name&&output)await page.screenshot({path:join(output,name+'-'+width+'.png'),scale:'css'});
  };
  await page.evaluate(async()=>{await Promise.all([...document.fonts].map(f=>f.load()));});
  await render('title',60);
  await tap(210,wide?370:597);
  await render('teams',30);
  await tap(wide?894:357,78);
  assert.ok(await page.evaluate(()=>showLineup));
  for(let i=0;i<5;i++){
    assert.equal(await page.evaluate(()=>clubIndex),i);
    await page.evaluate(()=>{
      const team=CLUBS[clubIndex];
      for(let id=0;id<team.names.length;id++)prepPortrait(team,id);
    });
    await render('roster-'+i,20);
    await page.keyboard.press('ArrowRight');
  }
  await page.keyboard.press('Escape');
  await render(null,15);
  await page.waitForFunction(()=>BGM.active?.name==='title',null,{polling:50});
  await tap(wide?849:309,26);
  assert.ok(await page.evaluate(()=>!bgmOn&&!BGM.active));
  await tap(wide?849:309,26);
  await tap(wide?920:382,26);
  assert.ok(await page.evaluate(()=>!soundOn&&bgmOn));
  await tap(wide?920:382,26);
  await tap(210,wide?485:706);
  await render('setup');
  await tap(wide?710:210,wide?341:628);
  await render('intro',39);
  assert.equal(await page.evaluate(()=>G.phase),'banner');
  await page.waitForFunction(()=>BGM.active?.name==='game',null,{polling:50});
  await render('batting',119);
  await tap(wide?930:390,27);
  assert.ok(await page.evaluate(()=>homeConfirmOpen));
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(()=>!homeConfirmOpen));
  await page.evaluate(()=>{G.half='bot';startHalf();});
  await render('pitcher',40);
  await render('defense',75);
  await page.waitForFunction(()=>BGM.active?.name==='defense',null,{polling:50});
  for(let i=0;i<6;i++){
    const x=wide?760+125*(i%2):70+136*(i%3);
    const y=wide?355+70*Math.floor(i/2):670+54*Math.floor(i/3);
    await tap(x,y);
    assert.equal(await page.evaluate(()=>G.me.pitcher.arsenal.indexOf(G.selPitch)),i);
    await render('pitch-'+(i+1),10);
  }
  await page.keyboard.down('Space');
  await render('release',49);
  await page.keyboard.up('Space');
  assert.ok(await page.evaluate(()=>G.ball.type==='シンカー'&&G.ball.grade==='perfect'));
  await page.evaluate(()=>{G.cpuSwing=null;});
  await render('pitch',72);
  await page.evaluate(()=>{G.outs=0;G.phase='field';G.field=makeFieldPlay({power:.6,launch:.35,dir:.32});});
  await render('fly',48);
  await render('catch',70);
  assert.ok(await page.evaluate(()=>G.resKind==='flyout'&&G.outs===1));
  await render('next',62);
  await page.evaluate(()=>{newGame();G.me.idx=3;G.bases=G.me.lineup.slice(0,3);G.phase='field';
    G.field=makeFieldPlay({power:1.15,launch:.35,dir:.1});});
  await render('homer',139);
  assert.equal(await page.evaluate(()=>G.resKind),'hr');
  await page.evaluate(()=>endGame());
  await render('result',30);
  assert.equal(await page.evaluate(()=>G.mvp),3);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Browser checks passed at '+width+' × '+height);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    await check(browser,390,844);
    await check(browser,960,540);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
