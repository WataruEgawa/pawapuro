// Run the shipped single-file engine without starting its browser animation loop.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const html=readFileSync(join(__dirname,'../index.html'),'utf8');
const game=new vm.Script(html.match(/<script>([\s\S]+?)<\/script>/)[1],{filename:'index.html'});
const noop=()=>{};
function match(name,run){
  test(name,()=>{
    const env=vm.createContext({
      assert,performance,requestAnimationFrame:noop,setTimeout:noop,
      document:{getElementById:()=>({style:{},getContext:noop,addEventListener:noop})},
      window:{innerWidth:420,innerHeight:760,addEventListener:noop}
    });
    game.runInContext(env);
    vm.runInContext(`
      Math.random=srnd;
      newGame();
      function play(o){
        G.phase='field';
        return G.field=makeFieldPlay(o);
      }
      function until(done,limit=1500){
        for(let i=0;i<limit&&!done();i++)update(1/60);
        assert.ok(done(),'timed out in '+G.phase);
      }
      (${run})();
    `,env);
  });
}

match('Every pitch reaches its selected course, with distinct movement and speed',()=>{
  const pitches=Object.keys(PITCHES).map(type=>createPitch(type,.5,.8,145,0));
  for(const b of pitches){
    assert.deepEqual(ballWorld(b,0),RELEASE);
    assert.ok(Math.hypot(...V3.sub(ballWorld(b,1),b.end))<1e-8);
    assert.ok(b.inZone);
  }
  assert.ok(pitches[2].dur>pitches[0].dur);
  assert.ok(ballWorld(pitches[2],.5)[1]>ballWorld(pitches[0],.5)[1]);
  assert.ok(ballWorld(pitches[1],.5)[0]<ballWorld(pitches[0],.5)[0]);
});

match('Tap, timed release, late release and pause have distinct behavior',()=>{
  G.half='bot';beginPitch();
  G.charge={id:1,elapsed:.12};assert.equal(releaseGrade(),'normal');
  G.charge.elapsed=1;assert.equal(releaseGrade(),'miss');
  openHomeConfirm();update(.1);releasePitch(1);
  assert.equal(G.phase,'aim');closeHomeConfirm();
  G.charge={id:1,elapsed:.82};releasePitch(2);
  assert.equal(G.phase,'aim');releasePitch(1);
  assert.equal(G.ball.grade,'perfect');
  assert.ok(G.ball.spd>G.me.pitcher.maxSpd);
  const stamina=G.me.pitcher.stamina;
  releasePitch(1);assert.equal(G.me.pitcher.stamina,stamina);
  until(()=>G.me.pitcher.pitches===1);
  assert.equal(G.history.length,1);
});

match('Timing directs contact, and power trades reach for exit speed',()=>{
  function swing(dt,offset=0,mode='meet'){
    G.phase='pitch';G.swing=null;
    const b=G.ball=createPitch('ストレート',0,0,140,0);
    G.cursor={x:ZC.x+offset,y:ZC.y};
    b.t=1+(dt-SWING_LEAD)/b.dur;
    doSwing(mode);
    until(()=>G.phase!=='pitch');
    return G.pendingField;
  }
  const left=swing(-.06),right=swing(.06);
  assert.ok(left.flight.dir<0&&right.flight.dir>0);
  const regular=swing(0),power=swing(0,0,'power');
  assert.ok(power.flight.speed>regular.flight.speed);
  assert.ok(swing(0,44).flight);
  swing(0,44,'power');assert.equal(G.history.at(-1).call,'空振り');
  assert.equal(G.history.at(-1).missDirection,'球は左');
  G.strikes=2;swing(-.19);
  assert.equal(G.strikes,2);assert.equal(G.history.at(-1).call,'ファウル');
});

match('A completed plate appearance advances the order even on out three',()=>{
  G.outs=2;applyResult('strikeout');afterResult();
  assert.equal(G.phase,'change');assert.equal(G.me.idx,1);
  changeSides();changeSides();
  assert.equal(curBatter(),G.me.lineup[1]);
  assert.equal(G.outs,0);assert.equal(G.history.length,0);
});

match('Caught stealing does not consume an unfinished turn, ball four forces the runner',()=>{
  G.bases[0]=G.me.lineup[8];G.outs=2;G.phase='ready';
  startSteal(0);
  G.steal.pitch=createPitch('ストレート',0,0,144,0);
  finishSteal(G.steal,false);
  assert.equal(G.phase,'change');assert.equal(G.me.idx,0);
  newGame();G.balls=3;G.bases[0]=G.me.lineup[8];G.phase='ready';
  startSteal(0);G.steal.pitch=createPitch('ストレート',1.4,0,144,0);
  finishSteal(G.steal,false);
  assert.equal(G.outs,0);assert.equal(G.bases[0],curBatter());
  assert.equal(G.bases[1],G.me.lineup[8]);assert.equal(G.cpu.pitcher.pitches,1);
});

match('Double play is counted in two stages and cancels the run on a force third out',()=>{
  G.bases=[G.me.lineup[8],null,G.me.lineup[7]];G.outs=1;
  const f=play({power:.5,launch:-.45,dir:-.16});
  assert.ok(f.relay.out);
  until(()=>G.outs===2);
  assert.ok(f.elapsed>=f.throwArrival&&f.elapsed<f.relay.arrival);
  assert.equal(G.phase,'field');
  until(()=>G.phase==='fieldres');
  assert.equal(G.outs,3);assert.equal(G.resKind,'dp');
  assert.equal(totalP(),0);assert.equal(G.hits.p,0);
  assert.equal(f.outAnnounced,2);
});

match('Slow relay leaves the batter safe on a fielders choice',()=>{
  G.bases[0]=G.me.lineup[8];
  const f=play({power:.1,launch:-.7,dir:-.96});
  assert.equal(f.relay.out,false);
  until(()=>G.phase==='fieldres');
  assert.equal(G.resKind,'fc');assert.equal(G.outs,1);
  assert.equal(G.bases[0],curBatter());assert.equal(G.hits.p,0);
});

match('A tag waits for the runner, even if the throw already arrived',()=>{
  G.bases[2]=G.me.lineup[7];
  const f=play({power:.1,launch:.1,dir:-.36});
  planField(f,'go',3);
  assert.ok(f.airOut&&f.outTime>f.throwArrival);
  until(()=>f.elapsed>=f.throwArrival);
  assert.equal(G.outs,1);
  until(()=>G.phase==='fieldres');
  assert.equal(G.outs,2);assert.equal(totalP(),0);
});

match('Wall clearance immediately scores all runners and credits the batter once',()=>{
  G.bases=G.me.lineup.slice(1,4);
  const f=play({power:1.12,launch:.34,dir:0});
  assert.ok(f.flight.hr);
  until(()=>G.phase==='fieldres');
  assert.ok(f.elapsed>=f.catchTime&&f.elapsed<f.catchTime+.02);
  assert.equal(totalP(),4);assert.equal(curBatter().rbi,4);
  assert.equal(curBatter().hr,1);assert.equal(G.hits.p,1);
  until(()=>G.phase==='ready');
  assert.equal(totalP(),4);assert.equal(G.me.idx,1);
});

match('No runner disappears or shares a destination across defensive and running choices',()=>{
  for(let mask=0;mask<8;mask++)for(const mode of ['hold','auto','go']){
    G.bases=[0,1,2].map(i=>mask&(1<<i)?G.me.lineup[i+1]:null);
    for(const power of [.24,.5,.72,1]){
      const f=play({power,launch:.04,dir:-.6});
      for(let bag=0;bag<4;bag++){
        planField(f,mode,bag);
        const dest=f.runners.map(r=>r.dest).filter(n=>n!==3);
        assert.equal(new Set(dest).size,dest.length);
        assert.equal(f.runners.length,G.bases.filter(Boolean).length+(f.airOut?0:1));
        assert.ok(f.runners.every(r=>r.dest>=r.start));
      }
    }
  }
});

match('Full games reach the result screen for every difficulty and length',()=>{
  for(const diff of Object.keys(DIFF))for(const inn of [1,3,5,9]){
    titleSel={diff,inn};newGame();
    for(let step=0;scene==='game'&&step<90000;step++){
      if(G.phase==='aim')playerThrow(.55,.35);
      if(playerBatting()&&G.phase==='pitch'&&G.ball.t>.83&&!G.swing&&G.ball.inZone)doSwing();
      update(.05);
      assert.ok(G.outs>=0&&G.outs<=3);
      assert.ok(G.balls<=3&&G.strikes<=2);
    }
    assert.equal(scene,'end');assert.equal(G.inning,inn);
    assert.equal(G.outcome,totalP()>totalC()?'win':totalC()>totalP()?'lose':'draw');
  }
});

match('Changing a running order mid-play preserves the runner position',()=>{
  G.bases[1]=G.me.lineup[7];
  const f=play({power:.3,launch:.2,dir:0});
  planField(f,'go',3);
  f.elapsed=.9;
  const pos=()=>runnerPlace(f.runners.find(r=>r.start===1),f.elapsed);
  const before=pos();
  planField(f,'hold',3);
  assert.equal(pos().x,before.x);
  assert.equal(pos().z,before.z);
  f.elapsed+=.2;
  assert.ok(Math.abs(pos().x)<Math.abs(before.x));
  const back=pos();
  planField(f,'go',3);
  assert.ok(Math.abs(pos().x-back.x)<1e-7);
});

match('A ball returning off the wall cannot be caught for a fly out',()=>{
  let found=false;
  for(let i=60;i<=112&&!found;i++){
    const f=play({power:i/100,launch:.11,dir:.91});
    const wall=f.flight.wallIndex;
    if(wall>=0&&wall<f.path.length&&wall<f.flight.groundIndex){
      assert.equal(f.airOut,false);
      assert.equal(f.flight.hr,false);
      found=true;
    }
  }
  assert.ok(found);
});

match('Walk-off ends the game, a home run still scores every runner',()=>{
  G.inning=G.innings;G.half='bot';startHalf();
  G.bases=G.cpu.lineup.slice(1,4);
  play({power:1.15,launch:.35,dir:.1});
  until(()=>scene==='end');
  assert.equal(totalC(),4);assert.equal(G.outcome,'lose');
});

match('The standard fly gives the player time to read the ball at 20, 30 and 60 fps',()=>{
  for(const dt of [1/60,1/30,1/20]){
    for(const launch of [.35,.65]){
      seed=33;newGame();G.half='bot';startHalf();
      const f=play({power:.6,launch,dir:.32});
      assert.ok(f.airOut&&canPlanField(f));
      assert.equal(fieldRate(f),1);
      let frames=0,peak=0;
      while(f.elapsed<f.catchTime&&frames<300){
        assert.equal(G.outs,0);
        if(f.catchTime-f.elapsed<.38)assert.equal(fieldRate(f),1);
        peak=Math.max(peak,fieldRate(f));
        update(dt);frames++;
      }
      assert.ok(peak>1.4&&peak<1.9);
      const expected=launch===.35?2.57:3.20;
      assert.ok(Math.abs(frames*dt-expected)<.065);
      assert.equal(G.outs,1);
      assert.equal(G.resKind,launch===.35?'flyout':'popout');
      update(.05);
      assert.equal(G.outs,1);
    }
  }
});

match('Lineup and opponent selectors keep the two teams distinct',()=>{
  scene='title';menuStage='home';menuKey('enter');menuKey('l');
  assert.equal(menuStage,'teams');assert.equal(showLineup,true);
  menuKey('escape');assert.equal(showLineup,false);
  menuKey('arrowleft');assert.equal(clubIndex,4);
  menuKey('enter');assert.equal(menuStage,'setup');
  for(let i=0;i<10;i++){
    menuKey('arrowright');
    assert.notEqual(clubIndex,opponentIndex);
  }
  menuKey('enter');assert.equal(menuStage,'order');menuKey('enter');
  assert.equal(G.me.key,'foxes');assert.notEqual(G.cpu.key,G.me.key);
  assert.equal(G.me.pitcher.name,G.me.lineup[8].name);
});

match('Club strengths follow the selected team on either side of a match',()=>{
  for(const isPlayer of [true,false]){
    const [cats,gorillas,falcons,sharks,foxes]=CLUBS.map(c=>{
      seed=100;
      return makeClubTeam(c,isPlayer);
    });
    assert.ok(cats.lineup[0].meet>falcons.lineup[0].meet);
    assert.ok(gorillas.lineup[3].power>cats.lineup[3].power);
    assert.equal(falcons.pitcher.maxSpd,cats.pitcher.maxSpd+5);
    assert.ok(sharks.pitcher.breakScale>cats.pitcher.breakScale);
    assert.ok(runnerSeconds(foxes.lineup[2])<runnerSeconds(falcons.lineup[2]));
  }
});

match('The six pitch diagrams match the throw, and a held pitch locks selection',()=>{
  selectClub(3);newGame();G.half='bot';startHalf();beginPitch();
  const {arsenal,breakScale}=G.me.pitcher;
  assert.equal(arsenal.length,6);
  const fast=createPitch('ストレート',0,0,148,0,breakScale);
  for(const name of arsenal){
    selectPitch(name);
    assert.equal(G.selPitch,name);
    const b=createPitch(name,0,0,148,0,breakScale),delta=pitchBreak(name,breakScale);
    assert.ok(Math.abs(delta.x-(b.brk[0]-fast.brk[0])/ZONE.hw)<1e-8);
    assert.ok(Math.abs(delta.y+(b.brk[1]-fast.brk[1])/ZONE.hh)<1e-8);
  }
  const sink=pitchBreak('シンカー',breakScale);
  assert.ok(sink.x<0&&sink.y>0);
  selectPitch('シンカー');
  G.charge={id:5,elapsed:.08};selectPitch('フォーク');
  releasePitch(5);assert.equal(G.ball.type,'シンカー');
});

match('Music follows the inning, runners, batting side and final whistle',()=>{
  scene='title';assert.equal(wantedTrack(),'title');newGame();
  assert.equal(wantedTrack(),'game');
  G.bases[1]=G.me.lineup[3];assert.equal(wantedTrack(),'chance');
  G.half='bot';startHalf();assert.equal(wantedTrack(),'defense');
  G.inning=G.innings;assert.equal(wantedTrack(),'final');
  endGame();assert.equal(wantedTrack(),null);
});

test('Every roster member has a turntable and a portrait, and the game ships its kits and music',()=>{
  const canvas={style:{},getContext:noop,addEventListener:noop};
  const env=vm.createContext({
    performance,requestAnimationFrame:noop,setTimeout:noop,
    document:{getElementById:()=>canvas},Image:class {},
    window:{innerWidth:420,innerHeight:760,addEventListener:noop}
  });
  game.runInContext(env);
  const paths=vm.runInContext(`
    loadSquads(...CLUBS);
    for(const c of CLUBS)c.names.forEach((_,id)=>prepPortrait(c,id));
    Object.values(ART).map(im=>im.src)
  `,env);
  assert.equal(new Set(paths.filter(p=>p.endsWith('-views.webp'))).size,115);
  assert.equal(new Set(paths.filter(p=>p.endsWith('-portrait.webp'))).size,115);
  assert.equal(paths.filter(p=>p.endsWith('-kit.webp')).length,5);
  assert.equal(paths.filter(p=>p.endsWith('-banner.webp')).length,5);
  for(const path of paths){
    const image=readFileSync(join(__dirname,'..',path));
    assert.equal(image.toString('ascii',8,12),'WEBP',path);
  }
  for(const track of ['title','game','chance','defense','final']){
    assert.ok(readFileSync(join(__dirname,'../assets/music',track+'.mp3')).length>0);
  }
});

match('Introductions follow the batting order without delaying a delivery',()=>{
  G.half='bot';startHalf();G.strikes=2;applyResult('strikeout');afterResult();
  assert.equal(G.cpu.idx,1);
  assert.equal(G.orderClock,0);
  openHomeConfirm();update(.05);closeHomeConfirm();
  assert.equal(G.orderClock,0);
  until(()=>G.phase==='aim');
  assert.ok(G.orderClock>0&&G.orderClock<.4);
  playerThrow(0,0);
  assert.equal(G.phase,'windup');
  until(()=>G.phase==='pitch');
  assert.equal(G.orderClock,null);
});

match('A home run and the result screen feature the player who earned it',()=>{
  G.me.idx=3;G.bases=G.me.lineup.slice(0,3);
  play({power:1.15,launch:.35,dir:.1});
  until(()=>G.phase==='fieldres');
  const card=popups.find(p=>p.result==='hr');
  assert.equal(card.id,3);assert.equal(card.runs,4);
  endGame();assert.equal(G.mvp,3);
});


match('Changing fly speed preserves the catch, fielders and runner decisions',()=>{
  const times=[],outcomes=[];
  for(const speed of [0,1,2]){
    seed=33;newGame();G.bases[2]=G.me.lineup[5];
    setFlySpeed(speed);
    const f=play({power:.6,launch:.35,dir:.32});
    planField(f,'go',3);
    let ticks=0;
    while(f.elapsed<f.catchTime&&ticks<360){update(1/60);ticks++;}
    times.push(ticks);
    until(()=>G.phase==='fieldres');
    outcomes.push([f.catchTime,f.chaser.lab,f.pickup,G.resKind,G.outs,totalP()]);
  }
  assert.ok(times[0]>times[1]&&times[1]>times[2]);
  assert.deepEqual(outcomes[0],outcomes[1]);assert.deepEqual(outcomes[1],outcomes[2]);
});

match('The pitcher releases at the flight origin and recovers without a second ball',()=>{
  assert.ok(Math.hypot(...V3.sub(pitcherRig(.899999).ball,RELEASE))<.0001);
  assert.equal(pitcherRig(.90).ball,null);
  for(const recovery of [0,.33,.66,1])assert.equal(pitcherRig(1,recovery).ball,null);
  for(const joint of ['hip','head','shoulder','glove']){
    assert.ok(Math.hypot(...V3.sub(pitcherRig(1,1)[joint],pitcherRig(0)[joint]))<1e-6);
  }
  for(const x of [-1,0,1])for(const y of [-1,0,1]){
    const aim=zoneToWorld(x,y);
    const {bat}=batterRig(.48,aim,G.me);
    const reach=V3.dot(bat.dir,V3.sub(aim,bat.base));
    assert.ok(reach>.2&&reach<.85);
    assert.ok(Math.hypot(...V3.sub(aim,at3(bat.base,bat.dir,reach)))<1e-8);
  }
});

match('Swinging and looking strikeouts hold their call, then change sides only after out three',()=>{
  for(const miss of [true,false]){
    newGame();G.strikes=2;G.outs=miss?2:0;
    G.ball=createPitch('カーブ',.1,.45,144,0);
    if(miss)strikeSwingMiss();else judgeNoSwing();
    assert.ok(isStrikeout());
    assert.equal(G.msg,miss?'空振り三振':'見逃し三振');
    assert.equal(G.outs,miss?3:1);
    for(let i=0;i<90;i++)update(1/60);
    assert.equal(G.phase,'result');
    until(()=>!isStrikeout());
    assert.equal(G.phase,miss?'change':'ready');
    assert.equal(G.me.idx,1);
    if(miss){
      assert.equal(G.msg,'チェンジ');
      for(let i=0;i<90;i++)update(1/60);
      assert.equal(G.phase,'change');
      until(()=>G.phase==='banner');
      assert.equal(G.half,'bot');assert.equal(G.outs,0);
    }
  }
});

match('The last out announces the end when the home half is unnecessary or finished',()=>{
  for(const half of ['top','bot']){
    newGame();G.inning=G.innings;G.half=half;startHalf();
    if(half==='top')G.score.c[0]=1;
    G.outs=2;G.strikes=2;G.ball=createPitch('ストレート',0,0,138,0);
    judgeNoSwing();until(()=>G.phase==='change');
    assert.equal(G.msg,'試合終了');assert.ok(lastSide());
    until(()=>scene==='end');assert.equal(G.half,half);
  }
});

match('Even tall pop-ups stay clear of the status bar and the play controls',()=>{
  for(const wide of [true,false]){
    window.innerWidth=wide?1150:390;
    window.innerHeight=wide?540:844;
    resize();
    for(const power of [.6,.9,1.18])for(const dir of [-.96,0,.96]){
      const f=play({power,launch:1,dir});
      for(let t=0;t<f.catchTime;t+=.05){
        f.elapsed=t;
        const p=proj(fieldCamera(f),...fieldBallPos(f,f.t));
        assert.ok(p.x>leftEdge()+12&&p.x<rightEdge()-12);
        assert.ok(p.y>VIEW.y+155&&p.y<VIEW.y+VIEW.h-104);
      }
    }
  }
});

test('The compressed mesh archive covers both squads in every matchup',()=>{
  const env=vm.createContext({window:{}});
  vm.runInContext(readFileSync(join(__dirname,'../assets/league/meshes.js'),'utf8'),env);
  const {parts,meshes}=env.window.leagueModels;
  for(const key of ['cats','gorillas','falcons','sharks','foxes']){
    for(let i=1;i<=23;i++)assert.ok(parts[key+'/head'+i]?.length);
    for(const item of ['grip','shirt','shoe'])assert.ok(parts[key+'/'+item]?.length);
  }
  for(let i=1;i<=23;i++)assert.ok(parts['number'+i]?.length);
  for(const item of ['bat','ball','sphere','glove'])assert.ok(parts[item]?.length);
  for(const recipe of Object.values(parts)){
    for(const [index] of recipe)assert.ok(meshes[index]);
  }
  for(const mesh of meshes){
    const data=Buffer.from(mesh,'base64'),count=data.readUInt16LE(0),start=2+10*count;
    assert.ok(start<data.length);
    assert.equal((data.length-start)%6,0);
    for(let j=start;j<data.length;j+=2)assert.ok(data.readUInt16LE(j)<count);
  }
});

match('Every club has 13 fielders and 10 pitchers with distinct pitch mixes and five grades of form',()=>{
  const leaguePitches=new Set();
  for(const c of CLUBS){
    const team=makeClubTeam(c,true,74223);
    assert.equal(team.roster.length,23);
    assert.equal(new Set(team.roster.map(p=>p.name)).size,23);
    const arms=team.roster.filter(p=>p.arsenal);
    assert.equal(arms.length,10);
    assert.equal(new Set(arms.map(p=>p.arsenal.slice().sort().join())).size,10);
    assert.equal(arms.filter(p=>p.role==='先発').length,4);
    for(const b of team.roster){
      assert.ok(SKILLS[b.skill]&&FORM[b.form]);
      assert.ok(b.meet>0&&b.power>0&&b.speed>0);
    }
    for(const p of arms){
      assert.ok(p.arsenal.includes('ストレート'));
      G.me=team;setPitcher(team,p.id);
      const spokes=wheelLayout().nodes;
      assert.equal(new Set(spokes.map(n=>n.key)).size,p.arsenal.length);
      for(const {type,dx,dy} of spokes){
        leaguePitches.add(type);
        const delta=pitchBreak(type,p.breakScale);
        assert.equal(Math.sign(delta.x),dx);
        assert.equal(type==='ストレート'?-1:Math.abs(delta.y)<1.4?0:1,dy);
      }
    }
  }
  assert.equal(leaguePitches.size,Object.keys(PITCHES).length);
});

match('Pregame form is stable while browsing and affects contact and pitching',()=>{
  const club=CLUBS[1],days=Array.from({length:55},(_,i)=>makeClubTeam(club,true,1+i));
  const fielders=days.map(t=>t.roster[1]).sort((a,b)=>a.form-b.form);
  const pitchers=days.map(t=>t.pitcher).sort((a,b)=>a.form-b.form);
  assert.equal(fielders[0].form,0);assert.equal(fielders.at(-1).form,4);
  assert.ok(fielders[0].meet<fielders.at(-1).meet);
  assert.ok(pitchers[0].maxSpd<pitchers.at(-1).maxSpd);
  assert.ok(pitchScatter(pitchers[0],0)>pitchScatter(pitchers.at(-1),0));
  stage('order');const sheet=orderTeam;chooseTab('打順');moveOrder(1);
  assert.equal(orderTeam.lineup[1].id,0);
  assert.ok(!replaceFielder(sheet,1,9));assert.ok(replaceFielder(sheet,1,12));
  assert.ok(!replaceFielder(sheet,5,12));assert.ok(!replaceFielder(sheet,8,9));
  setPitcher(sheet,21);menuBack();menuAdvance();
  assert.equal(orderTeam,sheet);confirmRoster();
  assert.equal(G.me.pitcher.id,21);assert.equal(G.me.lineup[8],G.me.pitcher);
  assert.equal(playerId(G.me,defender(G.me,'中')),12);
  assert.equal(spotlightKey(G.me,1),'cats-13-portrait');
  assert.equal(new Set(G.me.lineup.map(p=>p.pos)).size,9);
});

match('The bullpen freezes play, preserves the count and locks out a replaced pitcher',()=>{
  G.half='bot';startHalf();beginPitch();
  G.outs=1;G.strikes=2;G.balls=1;
  const runner=G.bases[1]=G.cpu.lineup[1],before=G.me.pitcher;
  recordPitch(createPitch('カーブ',0,0,140,0),'空振り');
  G.charge={id:7,elapsed:.28};openBullpen();assert.ok(!bullpenOpen);
  G.charge=null;openBullpen();assert.ok(bullpenOpen);
  update(.25);assert.equal(G.timer,0);focusId=22;confirmRoster();
  assert.equal(G.phase,'relief');assert.equal(G.me.pitcher.id,22);
  assert.equal(G.me.pitcher.pitches,0);assert.equal(G.me.pitcher.stamina,1);
  assert.equal(before.pitches,1);assert.equal(G.me.lineup[8],G.me.pitcher);
  until(()=>G.phase==='aim');
  assert.equal(G.bases[1],runner);assert.deepEqual([G.balls,G.strikes,G.outs],[1,2,1]);
  assert.equal(G.history.length,1);assert.equal(G.selPitch,'ストレート');
  assert.ok(!setPitcher(G.me,before.id,true));
  const missing=Object.keys(PITCHES).find(k=>!G.me.pitcher.arsenal.includes(k));
  selectPitch(missing);assert.equal(G.selPitch,'ストレート');
  const pitch=G.me.pitcher.arsenal[1];selectPitch(pitch);playerThrow(0,.45);
  assert.equal(G.ball.type,pitch);assert.ok(G.me.pitcher.stamina<1);
});

match('The CPU responds to fatigue and uses its closer to protect a late lead',()=>{
  G.cpu.pitcher.stamina=.33;beginPitch();
  assert.equal(G.phase,'relief');
  assert.equal(G.cpu.retired[0],8);
  until(()=>G.phase==='windup');
  assert.ok(G.cpu.pitcher.arsenal.includes(G.ball.type));
  newGame();G.inning=G.innings;G.score.c[0]=2;startHalf();beginPitch();
  assert.equal(G.cpu.pitcher.role,'抑え');
});

match('A home run estimates carry beyond the wall and keeps all four runs through the celebration',()=>{
  G.bases=G.me.lineup.slice(1,4);
  const f=play({power:1.15,launch:.35,dir:.1});
  until(()=>f.applied);
  assert.ok(f.flight.projected>Math.hypot(f.pickup[0],f.pickup[2]));
  assert.equal(homerCall(4),'満塁ホームラン');
  for(let i=0;i<180;i++)update(1/60);
  assert.equal(G.phase,'fieldres');assert.equal(totalP(),4);
  until(()=>G.phase==='ready');assert.equal(totalP(),4);
  newGame();G.half='bot';G.inning=G.innings;G.score.c[0]=2;
  assert.equal(homerCall(2),'サヨナラ2ランホームラン');
});

match('Two-strike skills, heavy pitches and stamina savings affect the matchup',()=>{
  const b={...G.me.lineup[0],meet:.6,skill:'粘り打ち'},p=G.cpu.pitcher;
  p.skill='奪三振';
  const contact=contactSkill(b),spin=pitchSpin(p,'カーブ'),power=slugging(b,'meet',0);
  G.strikes=2;
  assert.ok(contactSkill(b)>contact);
  assert.ok(pitchSpin(p,'カーブ')>spin);
  p.skill='重い球';assert.ok(slugging(b,'meet',0)<power);
  const economical={...p,skill:'省エネ'};
  spendArm(economical,'カーブ');spendArm(p,'カーブ');
  assert.ok(economical.stamina>p.stamina);
});

match('MVP uses roster identities for a reserve starter and a replaced pitcher',()=>{
  assert.ok(replaceFielder(G.me,0,12));
  G.me.lineup[0].hr=1;endGame();
  assert.equal(G.mvp,12);
  newGame();G.half='bot';startHalf();G.strikes=2;
  const starter=G.me.pitcher;
  G.ball=createPitch('ストレート',0,0,140,0);
  judgeNoSwing();assert.equal(starter.strikeouts,1);
  assert.ok(setPitcher(G.me,22,true));endGame();
  assert.equal(G.mvp,starter.id);
});
