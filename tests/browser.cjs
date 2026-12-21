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
  const advanceTo=async phase=>page.evaluate(target=>{
    for(let i=0;i<600&&G.phase!==target;i++){tNow+=1/60;update(1/60);}
    if(G.phase!==target)throw Error('Expected '+target+', got '+G.phase);
  },phase);
  await page.evaluate(()=>{
    const renderModels=window.drawPlateModels;
    window.drawPlateModels=(...args)=>window.modelRendered=renderModels(...args);
  });
  await render('title',60);
  await tap(210,wide?370:597);
  await render('teams',30);
  await tap(wide?548:357,wide?443:322);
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
  // Select the Sharks via their banner row. Their ace has all six directions.
  await tap(wide?800:210,wide?325:558);
  assert.equal(await page.evaluate(()=>clubIndex),3);
  await render('sharks',27);
  const primary=()=>tap(wide?774:210,wide?485:710);
  await primary();
  await render('setup');
  await tap(wide?710:210,wide?341:628);
  await render('staff');
  assert.equal(await page.evaluate(()=>menuStage),'order');
  await tap(128,wide?174:168);
  await render('starter');
  assert.equal(await page.evaluate(()=>focusId),14);
  await primary();
  assert.equal(await page.evaluate(()=>orderTeam.pitcher.id),14);
  await render(null);
  await tap(210,84);
  await render('lineup');
  await tap(wide?380:333,84);
  await render('bench');
  await primary();
  await render('replacement');
  assert.equal(await page.evaluate(()=>orderTeam.lineup[0].id),12);
  await tap(wide?630:116,wide?420:716);
  await render('swap');
  assert.equal(await page.evaluate(()=>orderTeam.lineup[1].id),12);
  await primary();
  assert.ok(await page.evaluate(()=>G.me.pitcher.id===14&&G.me.lineup[1].id===12));
  await render('intro',39);
  assert.equal(await page.evaluate(()=>G.phase),'banner');
  await page.waitForFunction(()=>BGM.active?.name==='game',null,{polling:50});
  await render('batting',119);
  if(await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))){
    assert.ok(await page.evaluate(()=>window.modelRendered),'WebGL models failed to render');
  }
  await tap(wide?930:390,27);
  assert.ok(await page.evaluate(()=>homeConfirmOpen));
  const frozen=await page.evaluate(()=>G.timer);
  await render('pause',32);
  const speedY=(wide?270:380)+26;
  for(const i of [0,2,1]){
    await tap((wide?480:210)+(i-1)*110,speedY);
    assert.ok(await page.evaluate(i=>flySpeed===i&&localStorage.getItem('pawapuro.fly')===FLY_SPEEDS[i],i));
  }
  assert.equal(await page.evaluate(()=>G.timer),frozen);
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(()=>!homeConfirmOpen));
  await page.evaluate(()=>{
    G.ball=createPitch('ストレート',.12,.4,139,0);
    G.strikes=2;judgeNoSwing();
  });
  await render('called',33);
  assert.equal(await page.evaluate(()=>G.msg),'見逃し三振');
  await advanceTo('ready');
  await page.evaluate(()=>{
    window.savedGL=window.drawPlateModels;
    window.drawPlateModels=undefined;
  });
  await render('fallback',28);
  await page.evaluate(()=>window.drawPlateModels=window.savedGL);
  await page.evaluate(()=>{G.half='bot';startHalf();});
  await render('pitcher',40);
  await render('defense',75);
  await page.waitForFunction(()=>BGM.active?.name==='defense',null,{polling:50});
  await tap(wide?242:350,wide?250:590);
  await render('bullpen',10);
  assert.ok(await page.evaluate(()=>bullpenOpen&&G.phase==='aim'));
  await tap(122,92);
  await render('bullpen-ace');
  await primary();
  await render('relief',42);
  assert.ok(await page.evaluate(()=>G.phase==='relief'&&G.me.pitcher.id===8&&G.me.retired.includes(14)));
  await advanceTo('aim');
  await render('dial');
  const [cx,cy,rx,ry]=wide?[153,399,92,94]:[210,657,132,67];
  const directions=[[0,-1],[1,0],[1,1],[0,1],[-1,0],[-1,1]];
  for(const [i,[dx,dy]] of directions.entries()){
    await tap(cx+rx*dx,cy+ry*dy);
    assert.equal(await page.evaluate(()=>G.me.pitcher.arsenal.indexOf(G.selPitch)),i);
    await render('pitch-'+(i+1),10);
  }
  // Start at the baseball and drag upwards. Selecting never throws the pitch.
  const px=x=>box.x+x*box.width/(wide?960:420),py=y=>box.y+y*box.height/(wide?540:760);
  await page.mouse.move(px(cx),py(cy));await page.mouse.down();
  await page.mouse.move(px(cx),py(cy-ry),{steps:5});await page.mouse.up();
  assert.ok(await page.evaluate(()=>G.selPitch==='ストレート'&&G.phase==='aim'&&!G.charge));
  await page.keyboard.press('z');
  assert.equal(await page.evaluate(()=>G.selPitch),'シンカー');
  await page.keyboard.down('Space');
  await render('release',49);
  await page.keyboard.up('Space');
  assert.ok(await page.evaluate(()=>G.ball.type==='シンカー'&&G.ball.grade==='perfect'));
  await page.evaluate(()=>{G.cpuSwing=null;});
  await render('pitch',72);
  await page.evaluate(()=>{G.outs=0;G.phase='field';G.field=makeFieldPlay({power:.6,launch:.35,dir:.32});});
  await render('fly',48);
  await advanceTo('fieldres');
  await render('catch',21);
  assert.ok(await page.evaluate(()=>G.resKind==='flyout'&&G.outs===1));
  await advanceTo('ready');
  await render('next',12);
  await page.evaluate(()=>{
    G.outs=2;G.strikes=2;G.ball=createPitch('フォーク',.25,1.3,148,0);
    G.batAnim=.48;strikeSwingMiss();
  });
  await render('strikeout',38);
  assert.ok(await page.evaluate(()=>isStrikeout()&&G.msg==='空振り三振'&&G.outs===3));
  await advanceTo('change');
  await render('change',44);
  assert.ok(await page.evaluate(()=>G.msg==='チェンジ'&&G.outs===3));
  await advanceTo('banner');
  assert.ok(await page.evaluate(()=>G.half==='top'&&G.inning===2&&G.outs===0));

  await page.evaluate(()=>{newGame();G.me.idx=3;G.bases=G.me.lineup.slice(0,3);G.phase='field';
    G.field=makeFieldPlay({power:1.15,launch:.35,dir:.1});});
  await advanceTo('fieldres');
  await render('homer',38);
  assert.equal(await page.evaluate(()=>G.resKind),'hr');
  await page.evaluate(()=>endGame());
  await render('result',30);
  assert.equal(await page.evaluate(()=>G.mvp),3);

  // Real touch drags on the Canvas, including cancellation and a pitch taken
  // while holding the pad. The loop stays frozen between explicit steps.
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],id)=>({x:px(x),y:py(y),id}))
  });
  const leftPad=wide?[117,455]:[109,693],rightPad=wide?[843,455]:[311,693];
  const time=()=>tap(wide?930:390,27);
  const selectPausedMode=i=>tap((wide?480:210)-42+82*i,(wide?270:380)-87);
  await page.keyboard.press('Enter');
  await render(null);
  assert.equal(await page.evaluate(()=>batControl),'both');
  await tap(332,wide?495:716);
  assert.equal(await page.evaluate(()=>batControl),'right');
  await page.reload();
  await render('one-hand-title',60);
  assert.equal(await page.evaluate(()=>batControl),'right');
  await tap(210,wide?434:655);
  await render('right-pad');
  assert.ok(await page.evaluate(()=>training&&PAD.x>ZC.x));
  await tap(rightPad[0]+50,wide?352:614);
  assert.ok(await page.evaluate(()=>swingMode==='power'&&!G.practice));
  await touch('touchStart',rightPad);
  await touch('touchMove',[rightPad[0]+38,rightPad[1]-18]);
  assert.ok(await page.evaluate(()=>G.cursor.x>ZC.x&&G.cursor.y<ZC.y&&!G.practice));
  await touch('touchCancel');
  assert.ok(await page.evaluate(()=>!G.practice&&activePointers.size===0));
  await touch('touchStart',rightPad);
  await advanceTo('pitch');
  await page.evaluate(()=>{
    G.ball=createPitch('ストレート',0,0,140,0);
    G.ball.t=1-SWING_LEAD/G.ball.dur;
    draw();
  });
  assert.ok(await page.evaluate(()=>!G.swing));
  await touch('touchEnd');
  assert.ok(await page.evaluate(()=>G.swing.mode==='power'&&Math.abs(G.swing.dt)<.001));
  await advanceTo('contact');

  await page.evaluate(()=>newGame());
  await advanceTo('ready');
  await render(null);
  await time();await render(null);await selectPausedMode(1);
  await page.keyboard.press('Escape');
  await render('left-pad');
  assert.ok(await page.evaluate(()=>!training&&batControl==='left'&&PAD.x<ZC.x));
  await touch('touchStart',leftPad);
  await advanceTo('pitch');
  await advanceTo('ready');
  await advanceTo('pitch');
  await touch('touchEnd');
  assert.ok(await page.evaluate(()=>!G.swing));
  await touch('touchStart',leftPad);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await touch('touchEnd');
  assert.ok(await page.evaluate(()=>!G.swing));
  await render(null);
  await tap(...leftPad);
  assert.ok(await page.evaluate(()=>G.swing?.early));

  await advanceTo('ready');
  await time();await render(null);await selectPausedMode(0);
  await page.keyboard.press('Escape');
  await advanceTo('pitch');
  await render(null);
  await tap(...leftPad);
  assert.ok(await page.evaluate(()=>batControl==='both'&&!G.swing));
  await touch('touchStart',leftPad);
  await touch('touchStart',leftPad,[rightPad[0],rightPad[1]+20]);
  assert.ok(await page.evaluate(()=>G.swing?.early));
  await touch('touchEnd');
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
