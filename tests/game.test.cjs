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

match('A high fly uses a short cruise but preserves the catch across frame rates',()=>{
  for(const dt of [1/60,1/30,1/20]){
    for(const launch of [.35,.65]){
      seed=33;newGame();G.half='bot';startHalf();
      const f=play({power:.6,launch,dir:.32});
      assert.ok(f.airOut&&canPlanField(f));
      assert.equal(fieldRate(f),1);
      let frames=0,peak=0;
      while(f.elapsed<f.catchTime&&frames<200){
        assert.equal(G.outs,0);
        if(f.catchTime-f.elapsed<.2)assert.equal(fieldRate(f),1);
        peak=Math.max(peak,fieldRate(f));
        update(dt);frames++;
      }
      assert.ok(peak>2.5);
      assert.ok(frames*dt>1.5&&frames*dt<2.0);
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
  menuKey('enter');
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

test('Every starter has a turntable and a portrait, and the game ships its kits and music',()=>{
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
  assert.equal(new Set(paths.filter(p=>p.endsWith('-views.webp'))).size,45);
  assert.equal(new Set(paths.filter(p=>p.endsWith('-portrait.webp'))).size,45);
  assert.equal(paths.filter(p=>p.endsWith('-kit.webp')).length,5);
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
