// Close-up players share the game camera. Render them into a small transparent
// depth buffer, then composite with the stadium, pitch guides and scoreboard.
(() => {
  const vertex = `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec4 albedo;
  uniform mat4 model;
  uniform mat3 camera;
  uniform vec3 eye;
  uniform vec4 viewport;
  uniform vec3 tint;
  out vec3 N, P;
  out vec4 color;
  void main(){
    P=(model*vec4(position,1.)).xyz;
    N=normalize(transpose(inverse(mat3(model)))*normal);
    color=vec4(albedo.rgb*tint,albedo.a);
    vec3 q=camera*(P-eye);
    gl_Position=vec4(q.xy*viewport.xy+viewport.zw*q.z,q.z-.4,q.z);
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec3 N, P;
  in vec4 color;
  uniform vec3 eye, chin;
  out vec4 outputColor;
  void main(){
    vec3 n=normalize(N), v=normalize(eye-P), l=normalize(vec3(.66,.91,-.43));
    float key=max(0.,dot(n,l));
    float hemi=.5+.5*n.y;
    float gloss=pow(max(dot(normalize(l+v),n),0.),32.);
    float rim=pow(1.-clamp(dot(n,v),0.,1.),3.)*smoothstep(-.35,.48,n.y);
    float bounce=max(0.,dot(n,normalize(vec3(-.6,.15,.8))));
    float shade=1.-.31*(1.-smoothstep(.03,.33,distance(P,chin)));
    vec3 sky=mix(vec3(.37,.31,.32),vec3(.62,.75,.98),hemi);
    vec3 light=sky+vec3(1.03,.91,.78)*key+vec3(.58,.8,1.)*bounce;
    vec3 linear=pow(color.rgb,vec3(2.2))*light+.085*gloss;
    linear=linear*color.a*shade+(.32*rim+.055*bounce)*vec3(.94,.94,1.);
    outputColor=vec4(pow(linear,vec3(1./2.2)),1.);
  }`;

  function build(gl,assets){
    const program=gl.createProgram();
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,code);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uni={};
    for(const name of ['eye','camera','viewport','model','tint','chin'])uni[name]=gl.getUniformLocation(program,name);
    gl.enable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
    const cache=new Map(),chunks=new Map();
    // Assemble the shared objects once per player, then draw the entire head
    // or uniform in a single call. Indices restart for each exported object.
    function upload(key){
      const values=[],indices=[];
      for(const [index,rgb] of assets.parts[key]){
        if(!chunks.has(index)){
          const bytes=Uint8Array.from(atob(assets.meshes[index]),c=>c.charCodeAt(0));
          chunks.set(index,new DataView(bytes.buffer));
        }
        const data=chunks.get(index),count=data.getUint16(0,true),base=values.length/10;
        let off=2;
        for(let j=0;j<count;j++,off+=10){
          for(let a=0;a<6;a+=2)values.push(data.getInt16(off+a,true)/10000);
          for(let a=6;a<9;a++)values.push(data.getInt8(off+a)/127);
          values.push((rgb>>16)/255,(rgb>>8&255)/255,(rgb&255)/255,data.getUint8(off+9)/255);
        }
        for(;off<data.byteLength;off+=2)indices.push(base+data.getUint16(off,true));
      }
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const vbo=gl.createBuffer(),ibo=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);
      for(let i=0;i<3;i++){
        gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,12*i);
        gl.enableVertexAttribArray(i);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(indices),gl.STATIC_DRAW);
      cache.set(key,{vao,vbo,ibo,count:indices.length});
    }
    const {add,sub,mul,norm,cross,mix}=V3,up=[0,1,0];
    function draw(key,center,axes,size,tint=[1,1,1]){
      if(!cache.has(key))upload(key);
      const mesh=cache.get(key),matrix=[];
      for(let i=0;i<3;i++)matrix.push(...mul(axes[i],typeof size==='number'?size:size[i]),0);
      matrix.push(...center,1);
      // The game camera looks down positive Z. Swapping Blender's up axis
      // reverses winding for the uniform and head, but not the limb frames.
      gl.frontFace(V3.dot(cross(axes[0],axes[1]),axes[2])>0?gl.CW:gl.CCW);
      gl.uniformMatrix4fv(uni.model,false,matrix);
      gl.uniform3fv(uni.tint,tint);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0);
    }
    // Local Z is up. Local -Y faces the viewer in the source Blender models.
    function axes(front,vertical=up){
      const x=norm(cross(front,vertical)),z=norm(cross(x,front));
      return [x,mul(front,-1),z];
    }
    function along(dir){
      const x=norm(cross(dir,Math.abs(dir[2])<.96?[0,0,1]:up));
      return [x,norm(cross(dir,x)),dir];
    }
    function oval(center,radius,color){
      draw('sphere',center,[[1,0,0],up,[0,0,1]],radius,color);
    }
    function limb(a,b,r,color){
      const d=sub(b,a);
      draw('sphere',mix(a,b,.5),along(norm(d)),[r,r,Math.hypot(...d)*.5+r*.68],color);
    }
    const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
    function player(team,id,p){
      const {hip,shoulder,feet,knees,hands,elbows,bat,faceDir,head}=p;
      const label=team.key+'/',kit=rgb(team.c1),trim=rgb(team.accent);
      const cream=rgb(team.c2),axis=axes(faceDir,norm(sub(shoulder,hip)));
      const f=p.scale||1;
      gl.uniform3fv(uni.chin,add(head,[0,-.285*f,0]));
      for(let i=0;i<2;i++){
        const sign=i?1:-1;
        const root=add(hip,mul(p.side,sign*.09*f));
        const knee=knees[i],heel=add(feet[i],[0,.074*f,0]);
        limb(root,knee,.082*f,cream);
        limb(knee,heel,.060*f,kit);
        limb(knee,mix(knee,heel,.42),.075*f,cream);
        const toe=p.toes[i],out=norm(cross(toe,up));
        draw(label+'shoe',add(feet[i],mul(toe,.034*f)),[toe,out,up],.106*f);
        const joint=add(shoulder,mul(p.side,sign*.137*f));
        limb(joint,elbows[i],.076*f,kit);
        limb(mix(joint,elbows[i],.69),elbows[i],.072*f,trim);
        limb(elbows[i],hands[i],.059*f,kit);
        limb(mix(elbows[i],hands[i],.65),hands[i],.062*f,trim);
      }
      const center=mix(hip,shoulder,.43),size=[.198*f,.193*f,.195*f];
      draw(label+'shirt',center,axis,size);
      if(faceDir[2]>0)draw('number'+(id+1),center,axis,size,kit);
      draw(label+'head'+(id+1),head,axes(p.look,[p.tilt,1,p.nod]),.32*f);
      if(bat){
        draw('bat',bat.base,along(bat.dir),1);
        const basis=along(bat.dir);
        for(const hand of hands)draw(label+'grip',hand,basis,.25);
      }else{
        draw('glove',hands[0],axes(p.gloveDir,[.26,1,.04]),.136*f);
        oval(hands[1],.067*f,trim);
        if(p.ball)draw('ball',p.ball,axes(faceDir),1);
      }
    }
    return function render(camera,frame,batTeam,batPose,pitchTeam,pitchPose){
      for(const [key,mesh] of cache){
        const [club,part]=key.split('/');
        if(part&&club!==batTeam.key&&club!==pitchTeam.key){
          gl.deleteVertexArray(mesh.vao);gl.deleteBuffer(mesh.vbo);gl.deleteBuffer(mesh.ibo);
          cache.delete(key);
        }
      }
      const {x,y,w,h}=frame,{R,U,F,f,cx,cy,pos}=camera;
      gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(uni.camera,false,[0,1,2].flatMap(i=>[R[i],U[i],F[i]]));
      gl.uniform4f(uni.viewport,2*f/w,2*f/h,2*(cx-x)/w-1,1-2*(cy-y)/h);
      gl.uniform3fv(uni.eye,pos);
      player(pitchTeam,pitchTeam.pitcher.id,pitchPose);
      player(batTeam,batTeam.lineup[batTeam.idx].id,batPose);
    };
  }

  let surface,render,unavailable=false;
  // Count sustained missed frames only on the close-up camera, never an
  // isolated shader compilation, app switch or paused game. Reduce pixel
  // density first. Keep the pitch clock responsive on software-only GPUs.
  let rendered=false,lowDensity=false,slowFrames=0;
  window.plateFrameTime=ms=>{
    if(!rendered)return;
    rendered=false;
    if(ms>300||document.hidden||homeConfirmOpen)return;
    slowFrames=ms>(lowDensity?44:36)?slowFrames+1:Math.max(0,slowFrames-2);
    if(slowFrames>=12){
      if(lowDensity)unavailable=true;
      lowDensity=true;slowFrames=0;
    }
  };
  window.drawPlateModels=function(camera,batTeam,batPose,pitchTeam,pitchPose){
    if(unavailable||!window.leagueModels)return false;
    try{
      if(!surface){
        surface=document.createElement('canvas');
        surface.addEventListener('webglcontextlost',e=>{e.preventDefault();render=null;});
        surface.addEventListener('webglcontextrestored',()=>{render=null;});
      }
      const gl=surface.getContext('webgl2',{alpha:true,antialias:true,depth:true});
      if(!gl){unavailable=true;return false;}
      if(gl.isContextLost())return false;
      if(!render)render=build(gl,window.leagueModels);
      const frame={x:isWide()?-99:0,y:166,w:isWide()?532:420,h:486};
      const factor=lowDensity?1:clamp(SCALE*DPR,1,2);
      const width=Math.round(frame.w*factor),height=Math.round(frame.h*factor);
      if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
      render(camera,frame,batTeam,batPose,pitchTeam,pitchPose);
      ctx.drawImage(surface,frame.x,frame.y,frame.w,frame.h);
      rendered=true;
      return true;
    }catch(error){
      console.warn('3D plate view unavailable',error);
      unavailable=true;return false;
    }
  };
})();
