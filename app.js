(function(){
"use strict";
/* ============ helpers ============ */
var TAU = Math.PI*2;
function wrapPi(a){ while(a>Math.PI)a-=TAU; while(a<-Math.PI)a+=TAU; return a; }
function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function dist(ax,ay,bx,by){ var dx=ax-bx, dy=ay-by; return Math.sqrt(dx*dx+dy*dy); }
function $(id){ return document.getElementById(id); }

/* ============ scales & modules ============ */
var SCALES = {
  room:  { world:12, label:"Room · 12 m", periods:[2.83,2.00,1.41,1.00,0.71] },
  yard:  { world:24, label:"Yard · 24 m", periods:[5.66,4.00,2.83,2.00,1.41] },
  field: { world:48, label:"Field · 48 m", periods:[11.31,8.00,5.66,4.00,2.83] }
};
var MOD_COLORS = ["#3b82f6","#06b6d4","#10b981","#f59e0b","#ef4444"];
var MOD_ROT = [0, 0.14, -0.09, 0.21, 0.05]; /* radians, per-module orientation */
var modules = []; /* {period, ka:[x,y], kb:[x,y], kc:[x,y], phase:[a,b]} */

function buildModules(periods){
  modules = periods.map(function(L,i){
    var th = MOD_ROT[i], k = TAU/L;
    function kv(ang){ var a=th+ang; return [k*Math.cos(a), k*Math.sin(a)]; }
    return { period:L, ka:kv(0), kb:kv(Math.PI/3), kc:kv(2*Math.PI/3), phase:[0,0] };
  });
}
function phasesAt(x,y){
  return modules.map(function(m){ return [ m.ka[0]*x + m.ka[1]*y, m.kb[0]*x + m.kb[1]*y ]; });
}
function setPhasesFromPos(x,y){ var p=phasesAt(x,y); modules.forEach(function(m,i){ m.phase[0]=p[i][0]; m.phase[1]=p[i][1]; }); }
function gridValue(m,x,y){ /* 3 plane waves -> hexagonal fields, 0..1 */
  var s = Math.cos(m.ka[0]*x+m.ka[1]*y) + Math.cos(m.kb[0]*x+m.kb[1]*y) + Math.cos(m.kc[0]*x+m.kc[1]*y);
  return clamp((s+1.5)/4.5, 0, 1); /* peaks =1 at lattice points */
}
function cellFiring(m){ /* one cell, preferred phase 0 */
  var a=m.phase[0], b=m.phase[1];
  var s = Math.cos(a)+Math.cos(b)+Math.cos(a-b);
  return clamp((s+1.5)/4.5,0,1);
}

/* ============ residue decoder ============ */
/* Find the (x,y) in the arena whose phases best match the modules' live
   phases. Coarse global search, then shrinking-step hill refinement. */
function phaseCost(x,y){
  var c=0;
  for(var i=0;i<modules.length;i++){
    var m=modules[i];
    var da = wrapPi((m.ka[0]*x+m.ka[1]*y) - m.phase[0]);
    var db = wrapPi((m.kb[0]*x+m.kb[1]*y) - m.phase[1]);
    c += (1-Math.cos(da)) + (1-Math.cos(db));
  }
  return c;
}
function refinePoint(start, startCost, world, step0){
  var best=[start[0], start[1]], bc=startCost, s=step0;
  while(s > 0.015){
    var improved=false;
    for(var dx=-1;dx<=1;dx++) for(var dy=-1;dy<=1;dy++){
      if(!dx&&!dy) continue;
      var nx=clamp(best[0]+dx*s,0,world), ny=clamp(best[1]+dy*s,0,world);
      var nc=phaseCost(nx,ny);
      if(nc<bc-1e-9){ bc=nc; best=[nx,ny]; improved=true; }
    }
    if(!improved) s/=2;
  }
  return {x:best[0], y:best[1], cost:bc};
}
function perModuleCosts(x,y){
  return modules.map(function(m){
    var da=wrapPi((m.ka[0]*x+m.ka[1]*y)-m.phase[0]);
    var db=wrapPi((m.kb[0]*x+m.kb[1]*y)-m.phase[1]);
    return (1-Math.cos(da))+(1-Math.cos(db)); /* 0 = perfect, 4 = worst */
  });
}
function confFromCosts(bestCost, secondCost){
  /* Agreement: modules fighting at the winner raises its cost.
     Exp curve: cost 0 -> 100%, 1 -> 72%, 3 -> 37%, 6 -> 14%. */
  var agreement=Math.exp(-bestCost/3);
  /* Uniqueness: gap to the next alias far away. Gap 0 -> 0%, 2 -> 63%, 5 -> 92%. */
  var gap=Math.max(0, secondCost-bestCost);
  var uniqueness=1-Math.exp(-gap/2);
  var confidence=clamp(0.62*agreement+0.38*uniqueness, 0, 1);
  return {agreement:agreement, uniqueness:uniqueness, gap:gap, confidence:confidence};
}
function confLabel(c){ return c>=0.75?"High":(c>=0.45?"Medium":"Low"); }
function confColor(c){ return c>=0.75?"#0e7c6b":(c>=0.45?"#b45309":"#c2410c"); }
function confHex(c){ return c>=0.75?"#2dd4bf":(c>=0.45?"#f5b14c":"#fb923c"); }
function decode(world){
  var finest = modules[modules.length-1].period;
  var step = finest/3, best=null, bc=1e9, x, y;
  var coarse=[];
  for(x=step/2;x<world;x+=step){ for(y=step/2;y<world;y+=step){
    var c=phaseCost(x,y); coarse.push([x,y,c]);
    if(c<bc){ bc=c; best=[x,y]; }
  }}
  var r1=refinePoint(best, bc, world, step);
  best=[r1.x, r1.y]; bc=r1.cost;
  /* second-best alias: best coarse point at least one finest period away, then refined */
  var second=null, sc=1e9;
  for(var i=0;i<coarse.length;i++){
    var p=coarse[i];
    if(dist(p[0],p[1],best[0],best[1]) < finest*0.95) continue;
    if(p[2]<sc){ sc=p[2]; second=[p[0],p[1]]; }
  }
  var secondCost=sc;
  if(second){
    var r2=refinePoint(second, sc, world, step);
    /* if refinement wandered back to the winner, keep the coarse cost */
    if(dist(r2.x,r2.y,best[0],best[1]) >= finest*0.6) secondCost=r2.cost;
  }
  if(!isFinite(secondCost) || secondCost<bc) secondCost=bc;
  var cm=confFromCosts(bc, secondCost);
  /* uncertainty: tight when modules agree, grows as they fight; floor is decoder resolution */
  var sigma=clamp(0.03 + (1-cm.agreement)*finest*1.15 + (1-cm.uniqueness)*0.22, 0.03, Math.max(0.6, finest*1.6));
  return {x:best[0], y:best[1], cost:bc, secondCost:secondCost, gap:cm.gap,
          agreement:cm.agreement, uniqueness:cm.uniqueness, confidence:cm.confidence,
          sigma:sigma, perModule:perModuleCosts(best[0],best[1])};
}

/* ============ state ============ */
var scaleKey="yard", world=24;
var truePos={x:12,y:12}, heading=-Math.PI/2, speedWalk=1.4;
var decoded={x:12,y:12};
var liveConf={confidence:1, agreement:1, uniqueness:1, gap:0, cost:0, secondCost:0, sigma:0.03, perModule:[0,0,0,0,0]};
var driftPct=1.5, wobbleDeg=2.0;
var driftAngle=0.6;               /* fixed rotational bias of the odometer */
var distWalked=0, simT=0, driftAccum=0;
var nodes=[], loops=0, lastNodeAt={x:12,y:12}, nodeSeq=0;
var trueTrail=[], estTrail=[];
var landmarks=[];
var keys={}, pointerDrive=null, autoDrive=false, autoTarget=null, goTarget=null;
var paused=false, lastClosureAt=0, closureCooldown={};
var selectedMod=3;

function makeLandmarks(w){
  return [
    {x:w*0.17, y:w*0.20, name:"Barn"},
    {x:w*0.83, y:w*0.24, name:"Front gate"},
    {x:w*0.80, y:w*0.80, name:"Old oak"},
    {x:w*0.20, y:w*0.79, name:"Pond"},
    {x:w*0.52, y:w*0.50, name:"House"}
  ];
}
function resetSim(){
  world = SCALES[scaleKey].world;
  buildModules(SCALES[scaleKey].periods);
  truePos={x:world/2,y:world/2}; heading=-Math.PI/2;
  setPhasesFromPos(truePos.x,truePos.y);
  decoded={x:truePos.x,y:truePos.y};
  liveConf={confidence:1, agreement:1, uniqueness:1, gap:0, cost:0, secondCost:0, sigma:0.03, perModule:[0,0,0,0,0]};
  distWalked=0; simT=0; driftAccum=0; nodes=[]; loops=0; nodeSeq=0;
  lastNodeAt={x:truePos.x,y:truePos.y};
  trueTrail=[{x:truePos.x,y:truePos.y}]; estTrail=[{x:truePos.x,y:truePos.y}];
  landmarks=makeLandmarks(world);
  autoDrive=false; goTarget=null; closureCooldown={};
  var ro=$("reconOut"); if(ro) ro.textContent="Not run yet — walk past a few landmarks so anchor nodes drop, then rebuild.";
  var rc=$("recon"); if(rc) rc.getContext("2d").clearRect(0,0,rc.width,rc.height);
  dropNode(true);
  log("Sim reset — " + SCALES[scaleKey].label + ", 5 modules, ratio √2 ≈ 1.41", "");
  updateStats();
}

/* ============ logging / flash ============ */
var logEl=$("log");
function log(msg, cls){
  var d=document.createElement("div");
  var t=document.createElement("span"); t.className="t"; t.textContent="["+simT.toFixed(1)+"s] ";
  var s=document.createElement("span"); if(cls)s.className=cls; s.textContent=msg;
  d.appendChild(t); d.appendChild(s);
  logEl.insertBefore(d, logEl.firstChild);
  while(logEl.children.length>40) logEl.removeChild(logEl.lastChild);
}
var flashTimer=null;
function flash(msg){
  var f=$("flash"); f.textContent=msg; f.classList.add("on");
  clearTimeout(flashTimer); flashTimer=setTimeout(function(){ f.classList.remove("on"); }, 2400);
}

/* ============ place nodes / map ============ */
function dropNode(silent){
  nodeSeq++;
  var near=null;
  landmarks.forEach(function(L){ if(dist(truePos.x,truePos.y,L.x,L.y)<2.2) near=L; });
  var ph=[]; modules.forEach(function(m){ ph.push(wrapPi(m.phase[0]), wrapPi(m.phase[1])); });
  /* snapshot the decoder's confidence at this exact moment — a node dropped
     while drifted is a less trustworthy map entry, and the map should say so */
  var snap=decode(world);
  nodes.push({ id:nodeSeq, ex:decoded.x, ey:decoded.y, tx:truePos.x, ty:truePos.y, ph:ph,
               label: near? near.name : ("Node "+nodeSeq), anchor: !!near,
               conf:+snap.confidence.toFixed(3), agree:+snap.agreement.toFixed(3),
               gap:+snap.gap.toFixed(3), sigma:+snap.sigma.toFixed(3) });
  lastNodeAt={x:truePos.x,y:truePos.y};
  if(!silent) log("Place node " + nodeSeq + " bound — 10-phase snapshot · confidence " + Math.round(snap.confidence*100) + "% (" + confLabel(snap.confidence).toLowerCase() + ")" + (near? ", anchored to "+near.name : ""), near?"good":(snap.confidence<0.45?"warn":""));
  updateStats(); updateStorage();
}

/* ============ map serialisation, storage stats, export ============ */
/* The map IS this object: per node, ten wrapped phases + label + anchor flag.
   Links are derived, never surveyed: Δphase between consecutive snapshots. */
function serializeMap(){
  var links=[];
  for(var i=1;i<nodes.length;i++){
    var a=nodes[i-1], b=nodes[i], dp=[];
    for(var j=0;j<10;j++) dp.push(+wrapPi(b.ph[j]-a.ph[j]).toFixed(4));
    links.push({from:a.id, to:b.id, dphase:dp, metres:+dist(a.ex,a.ey,b.ex,b.ey).toFixed(2)});
  }
  return { format:"gridcell-experience-map/1", scale:scaleKey, world_m:world,
    periods_m: modules.map(function(m){ return +m.period.toFixed(3); }),
    nodes: nodes.map(function(n){ return { id:n.id, label:n.label, anchor:n.anchor,
      confidence:n.conf, agreement:n.agree, alias_gap:n.gap, sigma_m:n.sigma,
      phases:n.ph.map(function(v){ return +v.toFixed(4); }) }; }),
    links: links };
}
function updateStorage(){
  if(!$("rStore")) return;
  var bytes=JSON.stringify(serializeMap()).length;
  var cells=Math.pow(world/0.02,2);            /* positions at the decoder's ~2 cm resolution */
  var bitsPer=Math.log2(cells);
  $("rStore").textContent=nodes.length+" nodes · "+bytes+" B as JSON";
  $("rBits").textContent="≈ "+Math.round(nodes.length*bitsPer)+" bits ("+bitsPer.toFixed(1)+" bits/node)";
  $("rRaster").textContent=(cells/1e6).toFixed(2)+" MB at 1 byte/cell";
  if(nodes.length){
    var mean=nodes.reduce(function(s,n){ return s+(n.conf||0); },0)/nodes.length;
    var low=nodes.filter(function(n){ return (n.conf||0)<0.45; }).length;
    if($("rMeanConf")) $("rMeanConf").textContent=Math.round(mean*100)+"% — "+confLabel(mean).toLowerCase()+" on average";
    if($("rLowConf")) $("rLowConf").textContent=low+" of "+nodes.length+(low?" — dropped while modules disagreed":"");
  }
}

/* ============ loop closure ============ */
function tryClosure(){
  if(!$("cClosure").checked) return;
  for(var i=0;i<landmarks.length;i++){
    var L=landmarks[i];
    if(dist(truePos.x,truePos.y,L.x,L.y) < 2.2){
      if(closureCooldown[L.name] && simT - closureCooldown[L.name] < 6) return;
      /* how far had we drifted? measure before snapping */
      var before = dist(decoded.x,decoded.y,truePos.x,truePos.y);
      var confBefore = Math.round(liveConf.confidence*100);
      setPhasesFromPos(truePos.x,truePos.y);
      var d2 = decode(world); decoded.x=d2.x; decoded.y=d2.y;
      liveConf=d2;
      closureCooldown[L.name]=simT; loops++;
      log("Loop closure at " + L.name + " — phases re-anchored, error was " + before.toFixed(2) + " m · confidence " + confBefore + "% → " + Math.round(d2.confidence*100) + "%", "good");
      flash("⌖ Loop closure — " + L.name + " · error " + before.toFixed(2) + " m → " + dist(decoded.x,decoded.y,truePos.x,truePos.y).toFixed(2) + " m");
      updateStats();
      return;
    }
  }
}

/* ============ module tiles ============ */
var modsEl=$("mods"), modCanvases=[], modFireBars=[], modAgreeBars=[], modAgreeVals=[];
function buildModTiles(){
  modsEl.innerHTML=""; modCanvases=[]; modFireBars=[]; modAgreeBars=[]; modAgreeVals=[];
  modules.forEach(function(m,i){
    var b=document.createElement("button"); b.type="button"; b.className="mod"+(i===selectedMod?" sel":"");
    b.setAttribute("aria-label","Overlay module "+(i+1));
    var cv=document.createElement("canvas"); cv.width=132; cv.height=132;
    /* static phase-space firing pattern for this cell */
    var ictx=cv.getContext("2d"), img=ictx.createImageData(132,132);
    for(var py=0;py<132;py++) for(var px=0;px<132;px++){
      var a=px/132*TAU, bb=py/132*TAU;
      var s=Math.cos(a)+Math.cos(bb)+Math.cos(a-bb);
      var v=Math.pow(clamp((s+1.5)/4.5,0,1),0.45), idx=(py*132+px)*4;
      img.data[idx]=16+v*36; img.data[idx+1]=34+v*196; img.data[idx+2]=44+v*158; img.data[idx+3]=255;
    }
    ictx.putImageData(img,0,0);
    var dot=document.createElement("canvas"); dot.width=132; dot.height=132;
    dot.style.cssText="position:absolute;inset:0;width:100%;height:100%";
    var holder=document.createElement("div"); holder.style.cssText="position:relative";
    holder.appendChild(cv); holder.appendChild(dot);
    var nm=document.createElement("div"); nm.className="mn";
    var sw=document.createElement("i"); sw.style.background=MOD_COLORS[i]; nm.append(sw, "Module "+(i+1));
    var mp=document.createElement("div"); mp.className="mp"; mp.textContent="λ = "+m.period.toFixed(2)+" m";
    var mf=document.createElement("div"); mf.className="mf"; var fill=document.createElement("i"); mf.appendChild(fill);
    var ma=document.createElement("div"); ma.className="ma";
    var mal=document.createElement("span"); mal.textContent="Agree";
    var mav=document.createElement("b"); mav.textContent="—"; ma.appendChild(mal); ma.appendChild(mav);
    var mb=document.createElement("div"); mb.className="mini-bar"; var mbf=document.createElement("i"); mbf.style.background="var(--teal)"; mb.appendChild(mbf);
    b.appendChild(holder); b.appendChild(nm); b.appendChild(mp); b.appendChild(mf); b.appendChild(ma); b.appendChild(mb);
    modAgreeBars.push(mbf); modAgreeVals.push(mav);
    (function(idx){ b.addEventListener("click",function(){ selectedMod=idx;
      Array.prototype.forEach.call(modsEl.children,function(c,j){ c.classList.toggle("sel", j===idx); });
    }); })(i);
    modsEl.appendChild(b);
    modCanvases.push(dot.getContext("2d")); modFireBars.push(fill);
  });
}
function drawModTiles(){
  modules.forEach(function(m,i){
    var ctx=modCanvases[i]; if(!ctx) return;
    ctx.clearRect(0,0,132,132);
    var px=((m.phase[0]%TAU)+TAU)%TAU/TAU*132, py=((m.phase[1]%TAU)+TAU)%TAU/TAU*132;
    ctx.strokeStyle="rgba(255,255,255,.35)"; ctx.beginPath(); ctx.moveTo(px,0); ctx.lineTo(px,132); ctx.moveTo(0,py); ctx.lineTo(132,py); ctx.stroke();
    ctx.fillStyle="#fff"; ctx.strokeStyle="#0b1520"; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(px,py,6,0,TAU); ctx.fill(); ctx.stroke();
    modFireBars[i].style.width=(cellFiring(m)*100).toFixed(0)+"%";
    if(modAgreeBars[i]){
      var mc=(liveConf.perModule && liveConf.perModule[i]!=null)? liveConf.perModule[i] : 0;
      var ag=Math.exp(-mc/2);
      modAgreeBars[i].style.width=(ag*100).toFixed(0)+"%";
      modAgreeBars[i].style.background= ag>=0.75? "#0e7c6b" : (ag>=0.45? "#d97706" : "#ea580c");
      if(modAgreeVals[i]) modAgreeVals[i].textContent=Math.round(ag*100)+"%";
    }
  });
}

/* ============ arena rendering ============ */
var arena=$("arena"), actx=arena.getContext("2d");
function w2c(x,y,S){ return [ x/world*S, y/world*S ]; } /* y down = south */
function drawArena(){
  var S=arena.width; actx.clearRect(0,0,S,S);
  /* ground */
  var g=actx.createLinearGradient(0,0,S,S);
  if(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches){ g.addColorStop(0,"#12291f"); g.addColorStop(1,"#0d1f1a"); }
  else { g.addColorStop(0,"#1d4034"); g.addColorStop(1,"#14332a"); }
  actx.fillStyle=g; actx.fillRect(0,0,S,S);
  /* metre grid */
  actx.strokeStyle="rgba(255,255,255,.07)"; actx.lineWidth=1; actx.beginPath();
  var stepM = world>=40?4:2;
  for(var mm=0;mm<=world;mm+=stepM){ var p=mm/world*S; actx.moveTo(p,0); actx.lineTo(p,S); actx.moveTo(0,p); actx.lineTo(S,p); }
  actx.stroke();
  /* selected module firing fields */
  if($("cFields").checked){
    var m=modules[selectedMod], L=m.period;
    actx.fillStyle=MOD_COLORS[selectedMod];
    /* lattice points: solve basis from ka,kb */
    var det=m.ka[0]*m.kb[1]-m.ka[1]*m.kb[0];
    var ax=( m.kb[1]/det)*TAU, ay=(-m.kb[0]/det)*TAU;   /* a-lattice vector */
    var bx=(-m.ka[1]/det)*TAU, by=( m.ka[0]/det)*TAU;   /* b-lattice vector */
    var R=L*0.30/world*S;
    for(var i=-2;i<Math.ceil(world/Math.abs(ax||L))+3;i++) for(var j=-2;j<Math.ceil(world/Math.abs(by||L))+3;j++){
      var lx=i*ax+j*bx, ly=i*ay+j*by;
      if(lx<-L||lx>world+L||ly<-L||ly>world+L) continue;
      var c=w2c(lx,ly,S);
      var rg=actx.createRadialGradient(c[0],c[1],0,c[0],c[1],R);
      rg.addColorStop(0,"rgba(255,255,255,.5)"); rg.addColorStop(.45,MOD_COLORS[selectedMod]+"cc"); rg.addColorStop(1,MOD_COLORS[selectedMod]+"00");
      actx.fillStyle=rg; actx.beginPath(); actx.arc(c[0],c[1],R,0,TAU); actx.fill();
    }
  }
  /* place nodes + links (decoded positions) */
  if(nodes.length){
    actx.strokeStyle="rgba(125,180,255,.55)"; actx.lineWidth=2; actx.setLineDash([5,4]); actx.beginPath();
    nodes.forEach(function(n,i){ var c=w2c(n.ex,n.ey,S); if(i===0)actx.moveTo(c[0],c[1]); else actx.lineTo(c[0],c[1]); });
    actx.stroke(); actx.setLineDash([]);
    nodes.forEach(function(n){
      var c=w2c(n.ex,n.ey,S);
      actx.fillStyle= confHex(n.conf!=null? n.conf : 1);
      actx.save(); actx.translate(c[0],c[1]); actx.rotate(Math.PI/4); actx.fillRect(-4.5,-4.5,9,9); actx.restore();
      if(n.anchor){ actx.strokeStyle="#7db4ff"; actx.lineWidth=1.6; actx.beginPath(); actx.arc(c[0],c[1],9,0,TAU); actx.stroke(); }
    });
  }
  /* trails */
  if($("cTrails").checked){
    function trail(pts,color,dash){
      if(pts.length<2) return;
      actx.strokeStyle=color; actx.lineWidth=2.5; actx.setLineDash(dash); actx.beginPath();
      pts.forEach(function(p,i){ var c=w2c(p.x,p.y,S); if(i===0)actx.moveTo(c[0],c[1]); else actx.lineTo(c[0],c[1]); });
      actx.stroke(); actx.setLineDash([]);
    }
    trail(trueTrail,"rgba(45,212,191,.9)",[]);
    trail(estTrail,"rgba(245,177,76,.9)",[7,5]);
  }
  /* landmarks */
  landmarks.forEach(function(L){
    var c=w2c(L.x,L.y,S), near=dist(truePos.x,truePos.y,L.x,L.y)<2.2;
    actx.strokeStyle= near? "#5eead4":"rgba(255,255,255,.35)"; actx.lineWidth=near?2.5:1.5;
    actx.beginPath(); actx.arc(c[0],c[1],2.2/world*S,0,TAU); actx.stroke();
    actx.fillStyle="#fff"; actx.beginPath(); actx.arc(c[0],c[1],5,0,TAU); actx.fill();
    actx.fillStyle="#0b1520"; actx.font="700 10px ui-monospace,monospace"; actx.textAlign="center"; actx.textBaseline="middle"; actx.fillText("⌖",c[0],c[1]+.5);
    actx.font="600 12.5px system-ui,sans-serif"; actx.fillStyle="#fff";
    actx.shadowColor="rgba(0,0,0,.7)"; actx.shadowBlur=4;
    actx.fillText(L.name,c[0],c[1]-2.2/world*S-11); actx.shadowBlur=0;
  });
  /* error tether */
  var tc=w2c(truePos.x,truePos.y,S), dc=w2c(decoded.x,decoded.y,S);
  actx.strokeStyle="rgba(251,146,60,.85)"; actx.lineWidth=1.5; actx.setLineDash([3,3]);
  actx.beginPath(); actx.moveTo(tc[0],tc[1]); actx.lineTo(dc[0],dc[1]); actx.stroke(); actx.setLineDash([]);
  /* uncertainty halo around decoded fix — radius is the decoder's own sigma */
  if(liveConf && liveConf.sigma){
    var ur=Math.max(10, liveConf.sigma/world*S);
    actx.fillStyle= liveConf.confidence>=0.75? "rgba(45,212,191,.13)" : (liveConf.confidence>=0.45? "rgba(245,177,76,.16)" : "rgba(251,146,60,.20)");
    actx.beginPath(); actx.arc(dc[0],dc[1],ur,0,TAU); actx.fill();
    actx.strokeStyle= liveConf.confidence>=0.75? "rgba(45,212,191,.45)" : (liveConf.confidence>=0.45? "rgba(245,177,76,.55)" : "rgba(251,146,60,.7)");
    actx.lineWidth=1.2; actx.setLineDash([4,4]); actx.beginPath(); actx.arc(dc[0],dc[1],ur,0,TAU); actx.stroke(); actx.setLineDash([]);
  }
  /* decoded marker */
  actx.strokeStyle="#f5b14c"; actx.lineWidth=3;
  actx.beginPath(); actx.arc(dc[0],dc[1],10,0,TAU); actx.stroke();
  actx.beginPath(); actx.moveTo(dc[0]-14,dc[1]); actx.lineTo(dc[0]+14,dc[1]); actx.moveTo(dc[0],dc[1]-14); actx.lineTo(dc[0],dc[1]+14); actx.stroke();
  /* true agent */
  actx.save(); actx.translate(tc[0],tc[1]); actx.rotate(heading+Math.PI/2);
  actx.fillStyle="#2dd4bf"; actx.strokeStyle="#06231d"; actx.lineWidth=2;
  actx.beginPath(); actx.moveTo(0,-13); actx.lineTo(9,10); actx.lineTo(0,5); actx.lineTo(-9,10); actx.closePath(); actx.fill(); actx.stroke();
  actx.restore();
  /* scale bar */
  actx.fillStyle="rgba(8,18,16,.75)"; actx.fillRect(S-118,S-34,106,22);
  actx.fillStyle="#d9f5ec"; actx.fillRect(S-108,S-24,5/world*S,3);
  actx.font="11px ui-monospace,monospace"; actx.textAlign="left"; actx.fillText("5 m",S-108+5/world*S+7,S-19);
}

/* ============ experience map ============ */
var expc=$("expmap"), ectx=expc.getContext("2d");
function drawExpMap(){
  var W=expc.width,H=expc.height; ectx.clearRect(0,0,W,H);
  ectx.fillStyle="#101b26"; ectx.fillRect(0,0,W,H);
  ectx.strokeStyle="rgba(255,255,255,.06)"; ectx.beginPath();
  for(var gx=0;gx<=W;gx+=38){ ectx.moveTo(gx,0); ectx.lineTo(gx,H); }
  for(var gy=0;gy<=H;gy+=38){ ectx.moveTo(0,gy); ectx.lineTo(W,gy); }
  ectx.stroke();
  function p(x,y){ return [ x/world*W, y/world*H ]; }
  landmarks.forEach(function(L){ var c=p(L.x,L.y);
    ectx.fillStyle="rgba(125,180,255,.16)"; ectx.beginPath(); ectx.arc(c[0],c[1],15,0,TAU); ectx.fill();
    ectx.fillStyle="#7db4ff"; ectx.font="600 11px system-ui,sans-serif"; ectx.textAlign="center"; ectx.fillText(L.name,c[0],c[1]-20);
  });
  if(nodes.length>1){
    ectx.strokeStyle="rgba(45,212,191,.6)"; ectx.lineWidth=2; ectx.beginPath();
    nodes.forEach(function(n,i){ var c=p(n.ex,n.ey); if(i===0)ectx.moveTo(c[0],c[1]); else ectx.lineTo(c[0],c[1]); });
    ectx.stroke();
  }
  nodes.forEach(function(n,i){
    var c=p(n.ex,n.ey), last=i===nodes.length-1;
    var cf=(n.conf!=null? n.conf : 1);
    /* uncertainty puff scaled by the node's stored sigma */
    if(n.sigma){ ectx.fillStyle="rgba(255,255,255,.07)"; ectx.beginPath(); ectx.arc(c[0],c[1],Math.max(7,n.sigma/world*W),0,TAU); ectx.fill(); }
    ectx.fillStyle= last? "#ffffff" : confHex(cf);
    ectx.save(); ectx.translate(c[0],c[1]); ectx.rotate(Math.PI/4); ectx.fillRect(-5,-5,10,10); ectx.restore();
    if(n.anchor){ ectx.strokeStyle="#7db4ff"; ectx.lineWidth=1.8; ectx.beginPath(); ectx.arc(c[0],c[1],11,0,TAU); ectx.stroke(); }
    if(last){ ectx.strokeStyle="#f5b14c"; ectx.lineWidth=1.6; ectx.beginPath(); ectx.arc(c[0],c[1],14,0,TAU); ectx.stroke(); }
    ectx.fillStyle="rgba(255,255,255,.85)"; ectx.font="10px ui-monospace,monospace"; ectx.textAlign="center";
    ectx.fillText("#"+n.id+" · "+Math.round(cf*100)+"%", c[0], c[1]+22);
  });
  var cc=p(decoded.x,decoded.y);
  ectx.strokeStyle="#f5b14c"; ectx.lineWidth=2; ectx.beginPath(); ectx.arc(cc[0],cc[1],13,0,TAU); ectx.stroke();
  $("mapHint").textContent = nodes.length + " nodes · " + Math.max(0,nodes.length-1) + " links";
}

/* ============ reconstruction: space from the sparse map alone ============ */
/* Decode a stored phase snapshot by temporarily loading it into the modules. */
function decodePhases(ph){
  var saved=modules.map(function(m){ return [m.phase[0],m.phase[1]]; });
  modules.forEach(function(m,i){ m.phase[0]=ph[i*2]; m.phase[1]=ph[i*2+1]; });
  var d=decode(world);
  modules.forEach(function(m,i){ m.phase[0]=saved[i][0]; m.phase[1]=saved[i][1]; });
  return d;
}
function convexHull(pts){ /* Andrew's monotone chain */
  var p=pts.slice().sort(function(a,b){ return a.x-b.x || a.y-b.y; });
  if(p.length<3) return p;
  function cross(o,a,b){ return (a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x); }
  var lo=[], hi=[], i, t;
  for(i=0;i<p.length;i++){ while(lo.length>=2 && cross(lo[lo.length-2],lo[lo.length-1],p[i])<=0) lo.pop(); lo.push(p[i]); }
  for(i=p.length-1;i>=0;i--){ while(hi.length>=2 && cross(hi[hi.length-2],hi[hi.length-1],p[i])<=0) hi.pop(); hi.push(p[i]); }
  lo.pop(); hi.pop(); return lo.concat(hi);
}
function hullArea(h){
  var a=0; for(var i=0;i<h.length;i++){ var p=h[i], q=h[(i+1)%h.length]; a+=p.x*q.y-q.x*p.y; }
  return Math.abs(a/2);
}
var recc=$("recon"), rctx=recc.getContext("2d");
function rederive(){
  /* positions come ONLY from decoding stored phases — ex/ey are never read here */
  var pts=nodes.map(function(n){ var d=decodePhases(n.ph); return {id:n.id, x:d.x, y:d.y, anchor:n.anchor, conf:(n.conf!=null?n.conf:d.confidence), reConf:d.confidence, sigma:d.sigma}; });
  /* landmarks = clusters of anchor nodes (nodes bound within 2.2 m of a sighting) */
  var clusters=[];
  pts.forEach(function(p){
    if(!p.anchor) return;
    var c=null;
    for(var i=0;i<clusters.length;i++){ if(dist(p.x,p.y,clusters[i].x,clusters[i].y)<2.0){ c=clusters[i]; break; } }
    if(!c){ c={x:p.x, y:p.y, n:0, members:[]}; clusters.push(c); }
    c.x=(c.x*c.n+p.x)/(c.n+1); c.y=(c.y*c.n+p.y)/(c.n+1); c.n++; c.members.push(p);
  });
  clusters.forEach(function(c){
    /* cluster confidence: tight spread, many visits, and high stored node confidence raise it */
    var ss=0; c.members.forEach(function(m){ ss+=Math.pow(dist(m.x,m.y,c.x,c.y),2); });
    c.spread=c.n? Math.sqrt(ss/c.n) : 0;
    c.sem=c.n>1? c.spread/Math.sqrt(c.n) : Math.max(c.spread, 0.85);
    c.meanConf=c.members.reduce(function(s,m){ return s+m.conf; },0)/Math.max(1,c.n);
    /* independent visits: members far apart in sequence count separately */
    var sorted=c.members.slice().sort(function(a,b){ return a.id-b.id; }), visits=1;
    for(var vi=1;vi<sorted.length;vi++){ if(sorted[vi].id-sorted[vi-1].id>3) visits++; }
    c.visits=visits;
    var nFactor=0.45+0.55*(1-Math.exp(-(c.n-1)/2));
    c.confidence=clamp(Math.exp(-c.sem/0.9)*nFactor*(0.7+0.3*c.meanConf), 0.03, 0.98);
    if(c.visits>=2) c.confidence=clamp(c.confidence*1.08, 0.03, 0.98);
  });
  clusters.sort(function(a,b){ return b.n-a.n; });
  clusters.forEach(function(c){ /* truth check only — the map itself cannot do this */
    var best=null, bd=1e9;
    landmarks.forEach(function(L){ var d=dist(c.x,c.y,L.x,L.y); if(d<bd){ bd=d; best=L; } });
    c.trueName=best? best.name : "—"; c.err=bd;
  });
  var hull=convexHull(pts), area=hullArea(hull);
  var minx=1e9,miny=1e9,maxx=-1e9,maxy=-1e9, pathLen=0;
  pts.forEach(function(p,i){ minx=Math.min(minx,p.x); miny=Math.min(miny,p.y); maxx=Math.max(maxx,p.x); maxy=Math.max(maxy,p.y);
    if(i) pathLen+=dist(pts[i-1].x,pts[i-1].y,p.x,p.y); });
  drawRecon(pts, clusters, hull, {minx:minx,miny:miny,maxx:maxx,maxy:maxy});
  /* report */
  var out=$("reconOut"); out.innerHTML="";
  var rows=document.createElement("div"); rows.className="rows recon-rows"; out.appendChild(rows);
  var anchorCount=pts.filter(function(p){ return p.anchor; }).length;
  if(clusters.length){
    clusters.forEach(function(c,i){
      var r=document.createElement("div"); r.className="row"; r.style.alignItems="center";
      var ks=document.createElement("span"); ks.className="k";
      ks.textContent="Derived landmark D"+(i+1)+" — "+c.n+" anchor"+(c.n>1?"s":"")+" · "+c.visits+" visit"+(c.visits>1?"s":"")+" · spread "+c.spread.toFixed(2)+" m";
      var vs=document.createElement("span"); vs.className="v"; vs.style.textAlign="right";
      var line1=document.createElement("div"); line1.textContent="("+c.x.toFixed(1)+", "+c.y.toFixed(1)+") m · truth: "+c.trueName+", off by "+c.err.toFixed(2)+" m";
      var confWrap=document.createElement("div"); confWrap.className="recon-conf"; confWrap.style.marginTop="5px";
      var track=document.createElement("span"); track.className="track";
      var fill=document.createElement("i"); fill.style.width=Math.round(c.confidence*100)+"%"; fill.style.background=confColor(c.confidence); track.appendChild(fill);
      var pct=document.createElement("span"); pct.className="pct"; pct.style.color=confColor(c.confidence); pct.textContent=Math.round(c.confidence*100)+"% "+confLabel(c.confidence).toLowerCase();
      confWrap.appendChild(track); confWrap.appendChild(pct);
      vs.appendChild(line1); vs.appendChild(confWrap);
      r.appendChild(ks); r.appendChild(vs); rows.appendChild(r);
    });
  } else {
    var r0=document.createElement("div"); r0.className="row";
    var k0=document.createElement("span"); k0.className="k"; k0.textContent="Derived landmarks";
    var v0=document.createElement("span"); v0.className="v"; v0.textContent="none — no anchor nodes yet";
    r0.appendChild(k0); r0.appendChild(v0); rows.appendChild(r0);
  }
  function rowIn(k,v){ var r=document.createElement("div"); r.className="row";
    var ks=document.createElement("span"); ks.className="k"; ks.textContent=k;
    var vs=document.createElement("span"); vs.className="v"; vs.textContent=v;
    r.appendChild(ks); r.appendChild(vs); rows.appendChild(r); }
  rowIn("Explored region (hull of nodes)", area.toFixed(0)+" m² of "+(world*world)+" m² — "+(100*area/(world*world)).toFixed(0)+"% of the arena");
  rowIn("Walk bounding box", (maxx-minx).toFixed(1)+" × "+(maxy-miny).toFixed(1)+" m of "+world+" × "+world+" m");
  rowIn("Path length from Δphase links", pathLen.toFixed(1)+" m across "+Math.max(0,pts.length-1)+" links");
  var meanStored=pts.length? pts.reduce(function(s,p){ return s+p.conf; },0)/pts.length : 0;
  var meanRe=pts.length? pts.reduce(function(s,p){ return s+p.reConf; },0)/pts.length : 0;
  var overallConf=clusters.length? clusters.reduce(function(s,c){ return s+c.confidence*c.n; },0)/Math.max(1,clusters.reduce(function(s,c){ return s+c.n; },0)) : meanRe;
  /* cycle consistency: revisits should land on top of each other — mean cluster spread is the residual */
  var cycleResid=clusters.length? clusters.reduce(function(s,c){ return s+c.spread*c.n; },0)/Math.max(1,anchorCount) : 0;
  rowIn("Map confidence — mean node (stored → re-decoded)", Math.round(meanStored*100)+"% → "+Math.round(meanRe*100)+"%");
  rowIn("Overall reconstruction confidence", Math.round(overallConf*100)+"% — "+confLabel(overallConf).toLowerCase()+(clusters.length? " (weighted by anchors)" : " (no landmarks yet)"));
  if(clusters.length) rowIn("Cycle consistency — revisit residual", cycleResid.toFixed(2)+" m mean spread at revisited places (0 = perfect loop closure)");
  var note=document.createElement("p"); note.className="recon-note";
  note.textContent="How to read the landmark scores: confidence rises with more anchor nodes, tighter spread, and more separate visits — and falls when the nodes that built the landmark were themselves dropped at low decode confidence. A single tight visit is still only ~45%: one drift episode can fake a cluster. Recovered: landmark positions (as anonymous clusters — "+anchorCount+" anchor nodes), the visited region, and the path's shape. Not recoverable: landmark names, anything never visited, obstacles, and the arena's true extent. The “truth” column is the sim grading itself — a real system would have no such check.";
  out.appendChild(note);
  log("Reconstruction from map alone: "+clusters.length+" landmark cluster(s), hull "+area.toFixed(0)+" m² ("+(100*area/(world*world)).toFixed(0)+"% of arena) · overall confidence "+Math.round(overallConf*100)+"%", "good");
}
function drawRecon(pts, clusters, hull, bb){
  var W=recc.width, H=recc.height; rctx.clearRect(0,0,W,H);
  rctx.fillStyle="#101b26"; rctx.fillRect(0,0,W,H);
  function p(x,y){ return [ x/world*W, y/world*H ]; }
  if(hull.length>2){
    rctx.fillStyle="rgba(45,212,191,.13)"; rctx.strokeStyle="rgba(45,212,191,.65)"; rctx.lineWidth=1.5; rctx.beginPath();
    hull.forEach(function(hp,i){ var c=p(hp.x,hp.y); if(i===0) rctx.moveTo(c[0],c[1]); else rctx.lineTo(c[0],c[1]); });
    rctx.closePath(); rctx.fill(); rctx.stroke();
  }
  rctx.strokeStyle="rgba(245,177,76,.8)"; rctx.lineWidth=1.5; rctx.setLineDash([4,4]);
  var b0=p(bb.minx,bb.miny), b1=p(bb.maxx,bb.maxy); rctx.strokeRect(b0[0],b0[1],b1[0]-b0[0],b1[1]-b0[1]); rctx.setLineDash([]);
  if(pts.length>1){
    rctx.strokeStyle="rgba(125,180,255,.75)"; rctx.lineWidth=2; rctx.beginPath();
    pts.forEach(function(pt,i){ var c=p(pt.x,pt.y); if(i===0) rctx.moveTo(c[0],c[1]); else rctx.lineTo(c[0],c[1]); });
    rctx.stroke();
  }
  pts.forEach(function(pt){ var c=p(pt.x,pt.y);
    rctx.fillStyle= pt.anchor? "#7db4ff":"rgba(45,212,191,.85)";
    rctx.save(); rctx.translate(c[0],c[1]); rctx.rotate(Math.PI/4); rctx.fillRect(-4,-4,8,8); rctx.restore(); });
  landmarks.forEach(function(L){ var c=p(L.x,L.y);
    rctx.fillStyle="rgba(255,255,255,.85)"; rctx.font="11px ui-monospace,monospace"; rctx.textAlign="center"; rctx.fillText("⌖",c[0],c[1]+4); });
  clusters.forEach(function(c,i){ var cc=p(c.x,c.y);
    var col=confHex(c.confidence||0.5);
    /* spread puff */
    if(c.spread){ rctx.fillStyle="rgba(255,255,255,.08)"; rctx.beginPath(); rctx.arc(cc[0],cc[1],Math.max(10,c.spread/world*W),0,TAU); rctx.fill(); }
    rctx.strokeStyle=col; rctx.lineWidth=2.5; rctx.beginPath(); rctx.arc(cc[0],cc[1],13,0,TAU); rctx.stroke();
    rctx.fillStyle=col; rctx.font="700 12px system-ui,sans-serif"; rctx.textAlign="center";
    rctx.fillText("D"+(i+1)+" · "+Math.round((c.confidence||0)*100)+"%", cc[0], cc[1]-19); });
  rctx.fillStyle="rgba(255,255,255,.6)"; rctx.font="11px system-ui,sans-serif"; rctx.textAlign="left";
  rctx.fillText("shaded = visited hull · dashed = walk bounds · ⌖ = true landmarks (grading only)", 10, H-10);
}

/* ============ readouts ============ */
function fmt(x){ return x.toFixed(2); }
function updateStats(){
  var err=dist(decoded.x,decoded.y,truePos.x,truePos.y);
  $("vErr").innerHTML=err.toFixed(2)+" <small>m</small>";
  $("statErr").className="stat "+(err<0.75?"err-ok":"err-bad");
  if($("vConf")){
    var pct=Math.round(liveConf.confidence*100);
    $("vConf").innerHTML=pct+"% <small>"+confLabel(liveConf.confidence)+"</small>";
    $("statConf").className="stat "+(liveConf.confidence>=0.75?"conf-high":(liveConf.confidence>=0.45?"conf-med":"conf-low"));
  }
  $("vDist").innerHTML=distWalked.toFixed(1)+" <small>m</small>";
  $("vNodes").textContent=nodes.length;
  $("vLoops").textContent=loops;
}
function updateReadout(){
  $("rTrue").textContent="("+fmt(truePos.x)+", "+fmt(truePos.y)+") m";
  $("rDec").textContent="("+fmt(decoded.x)+", "+fmt(decoded.y)+") m";
  var hd=((heading*180/Math.PI)%360+360)%360;
  $("rHead").textContent=hd.toFixed(0)+"°";
  var tp=phasesAt(truePos.x,truePos.y), slip=0;
  modules.forEach(function(m,i){ slip+=Math.abs(wrapPi(m.phase[0]-tp[i][0]))+Math.abs(wrapPi(m.phase[1]-tp[i][1])); });
  slip/=(modules.length*2);
  $("rSlip").textContent=(slip*180/Math.PI).toFixed(1)+"° of phase";
  $("rDriftAcc").textContent=driftAccum.toFixed(2)+" m of bad odometry";
  var best=null,bd=1e9; landmarks.forEach(function(L){ var d=dist(truePos.x,truePos.y,L.x,L.y); if(d<bd){bd=d;best=L;} });
  $("rNear").textContent=best? best.name+" · "+bd.toFixed(1)+" m":"—";
  if($("rAgree")) $("rAgree").textContent=Math.round(liveConf.agreement*100)+"% · cost "+liveConf.cost.toFixed(2);
  if($("rAlias")) $("rAlias").textContent="Δ "+liveConf.gap.toFixed(2)+" · uniqueness "+Math.round(liveConf.uniqueness*100)+"%";
  if($("rSigma")) $("rSigma").textContent="± "+liveConf.sigma.toFixed(2)+" m";
  if($("rConfBig")) $("rConfBig").textContent=Math.round(liveConf.confidence*100)+"%";
  if($("confBarFill")){ $("confBarFill").style.width=Math.round(liveConf.confidence*100)+"%"; $("confBarFill").style.background=confColor(liveConf.confidence); }
  if($("confPill")){ var lab=confLabel(liveConf.confidence); $("confPill").textContent=lab+" confidence"; $("confPill").className="conf-pill "+(liveConf.confidence>=0.75?"high":(liveConf.confidence>=0.45?"med":"low")); }
  if($("rCost")) $("rCost").textContent="cost "+liveConf.cost.toFixed(2)+" · 2nd "+liveConf.secondCost.toFixed(2);
  if($("confExplain")){
    $("confExplain").textContent= liveConf.confidence>=0.75
      ? "Modules agree and the winner is well clear of its aliases. This fix is safe to bind a place node to."
      : (liveConf.confidence>=0.45
        ? "Some disagreement or a close alias. A node dropped now will carry this middling score in the map — keep walking or wait for a landmark."
        : "Modules are fighting or an alias is nearly as good as the winner. Treat this position as a guess: don't trust new nodes here until a loop closure re-anchors the phases.");
  }
  $("clock").textContent="t = "+simT.toFixed(1)+" s";
  updateStats();
}

/* ============ motion ============ */
function currentInputVector(){
  var vx=0, vy=0;
  if(keys["arrowup"]||keys["w"]) vy-=1;
  if(keys["arrowdown"]||keys["s"]) vy+=1;
  if(keys["arrowleft"]||keys["a"]) vx-=1;
  if(keys["arrowright"]||keys["d"]) vx+=1;
  if(pointerDrive){ vx+=pointerDrive.x; vy+=pointerDrive.y; }
  if(goTarget){ var dx=goTarget.x-truePos.x, dy=goTarget.y-truePos.y, d=Math.hypot(dx,dy);
    if(d<0.4){ goTarget=null; } else { vx+=dx/d; vy+=dy/d; } }
  if(autoDrive){
    if(!autoTarget || dist(truePos.x,truePos.y,autoTarget.x,autoTarget.y)<1.2){
      autoTarget=landmarks[Math.floor(Math.random()*landmarks.length)];
    }
    var ax=autoTarget.x-truePos.x, ay=autoTarget.y-truePos.y, ad=Math.hypot(ax,ay)||1;
    vx+=ax/ad; vy+=ay/ad;
  }
  var m=Math.hypot(vx,vy); if(m>1){ vx/=m; vy/=m; }
  return {x:vx,y:vy};
}
var decodeTimer=0;
function step(dt){
  if(paused) return;
  simT+=dt;
  var v=currentInputVector();
  var moving = Math.hypot(v.x,v.y)>0.05;
  if(moving){
    var targetHeading=Math.atan2(v.y,v.x);
    var dh=wrapPi(targetHeading-heading);
    heading+=dh*Math.min(1,dt*10);
    var stepLen=speedWalk*dt;
    var dx=v.x*stepLen, dy=v.y*stepLen;
    truePos.x=clamp(truePos.x+dx,0.3,world-0.3);
    truePos.y=clamp(truePos.y+dy,0.3,world-0.3);
    distWalked+=stepLen;
    /* drifted odometry: scale error + slow rotational bias + wobble */
    var scale=1+driftPct/100;
    var rot=driftAngle*driftPct/100 + Math.sin(simT*0.7)*wobbleDeg*Math.PI/180*dt*3;
    var cs=Math.cos(rot), sn=Math.sin(rot);
    var ex=(dx*cs-dy*sn)*scale, ey=(dx*sn+dy*cs)*scale;
    driftAccum+=Math.abs(stepLen*(driftPct/100))+Math.abs(rot)*stepLen;
    modules.forEach(function(m){
      m.phase[0]+= m.ka[0]*ex + m.ka[1]*ey;
      m.phase[1]+= m.kb[0]*ex + m.kb[1]*ey;
    });
    /* trails */
    var lt=trueTrail[trueTrail.length-1];
    if(!lt||dist(lt.x,lt.y,truePos.x,truePos.y)>0.25) trueTrail.push({x:truePos.x,y:truePos.y});
    if(trueTrail.length>900) trueTrail.shift();
    /* auto place nodes */
    if($("cAutoNode").checked && dist(lastNodeAt.x,lastNodeAt.y,truePos.x,truePos.y)>2.5) dropNode(false);
    tryClosure();
  }
  decodeTimer-=dt;
  if(decodeTimer<=0){
    decodeTimer=0.12;
    var d=decode(world); decoded.x=d.x; decoded.y=d.y; liveConf=d;
    var le=estTrail[estTrail.length-1];
    if(!le||dist(le.x,le.y,decoded.x,decoded.y)>0.25) estTrail.push({x:decoded.x,y:decoded.y});
    if(estTrail.length>900) estTrail.shift();
    updateReadout();
  }
}

/* ============ main loop ============ */
var lastTs=null;
function frame(ts){
  if(lastTs===null) lastTs=ts;
  var dt=Math.min(0.05,(ts-lastTs)/1000); lastTs=ts;
  step(dt);
  drawArena(); drawExpMap(); drawModTiles();
  requestAnimationFrame(frame);
}

/* ============ input wiring ============ */
window.addEventListener("keydown",function(e){
  var k=e.key.toLowerCase();
  if(["arrowup","arrowdown","arrowleft","arrowright"," "].indexOf(k)>=0) e.preventDefault();
  keys[k]=true;
});
window.addEventListener("keyup",function(e){ keys[e.key.toLowerCase()]=false; });
document.querySelectorAll(".dpad button").forEach(function(b){
  var dir=b.getAttribute("data-dir");
  var keyMap={up:"arrowup",down:"arrowdown",left:"arrowleft",right:"arrowright"};
  function on(e){ e.preventDefault(); keys[keyMap[dir]]=true; b.classList.add("held"); }
  function off(){ keys[keyMap[dir]]=false; b.classList.remove("held"); }
  b.addEventListener("pointerdown",on); b.addEventListener("pointerup",off);
  b.addEventListener("pointerleave",off); b.addEventListener("pointercancel",off);
});
function arenaPoint(e){
  var r=arena.getBoundingClientRect();
  return { x:(e.clientX-r.left)/r.width*world, y:(e.clientY-r.top)/r.height*world };
}
arena.addEventListener("pointerdown",function(e){ arena.setPointerCapture(e.pointerId); var p=arenaPoint(e);
  pointerDrive={x:p.x-truePos.x, y:p.y-truePos.y}; var m=Math.hypot(pointerDrive.x,pointerDrive.y)||1; pointerDrive.x/=m; pointerDrive.y/=m; });
arena.addEventListener("pointermove",function(e){ if(!pointerDrive) return; var p=arenaPoint(e);
  var dx=p.x-truePos.x, dy=p.y-truePos.y, m=Math.hypot(dx,dy);
  pointerDrive = m<0.4? {x:0,y:0} : {x:dx/m,y:dy/m}; });
function endPointer(){ pointerDrive=null; }
arena.addEventListener("pointerup",endPointer); arena.addEventListener("pointercancel",endPointer);

$("rSpeed").addEventListener("input",function(){ speedWalk=parseFloat(this.value); $("oSpeed").textContent=speedWalk.toFixed(1)+" m/s"; });
$("rDrift").addEventListener("input",function(){ driftPct=parseFloat(this.value); $("oDrift").textContent=driftPct.toFixed(2).replace(/0+$/,"").replace(/\.$/,"")+"%"; if(driftPct===0)$("oDrift").textContent="0%"; });
$("rWobble").addEventListener("input",function(){ wobbleDeg=parseFloat(this.value); $("oWobble").textContent=wobbleDeg.toFixed(1)+"°/s"; });
$("segScale").querySelectorAll("button").forEach(function(b){
  b.addEventListener("click",function(){
    $("segScale").querySelectorAll("button").forEach(function(x){x.classList.remove("on");});
    b.classList.add("on"); scaleKey=b.getAttribute("data-scale");
    $("oScale").textContent=SCALES[scaleKey].label;
    selectedMod=3; resetSim(); buildModTiles();
    log("Scale changed — periods now " + SCALES[scaleKey].periods.map(function(p){return p.toFixed(2);}).join(", ") + " m", "warn");
  });
});
$("btnNode").addEventListener("click",function(){ dropNode(false); });
$("btnExport").addEventListener("click",function(){
  var blob=new Blob([JSON.stringify(serializeMap(),null,1)],{type:"application/json"});
  var a=document.createElement("a"); a.href=URL.createObjectURL(blob);
  a.download="experience-map-"+scaleKey+".json"; document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },400);
  log("Map exported — "+nodes.length+" nodes (phases + Δphase links only, no coordinates stored)","");
});
$("btnRecon").addEventListener("click",function(){ rederive(); });
$("btnReset").addEventListener("click",function(){ resetSim(); });
$("btnClearLog").addEventListener("click",function(){ logEl.innerHTML=""; });
$("btnPause").addEventListener("click",function(){ paused=!paused; this.textContent=paused?"▶ Resume":"❚❚ Pause"; this.classList.toggle("active",paused); });
$("btnAuto").addEventListener("click",function(){ autoDrive=!autoDrive; autoTarget=null; goTarget=null;
  this.textContent=autoDrive?"■ Stop the loop walk":"▶ Walk a loop for me"; this.classList.toggle("active",autoDrive);
  log(autoDrive?"Autopilot on — visiting landmarks in random order":"Autopilot off", autoDrive?"good":""); });
$("btnLandmark").addEventListener("click",function(){
  var best=null,bd=1e9; landmarks.forEach(function(L){ var d=dist(truePos.x,truePos.y,L.x,L.y); if(d<bd){bd=d;best=L;} });
  if(best){ goTarget={x:best.x,y:best.y}; autoDrive=false; $("btnAuto").textContent="▶ Walk a loop for me"; $("btnAuto").classList.remove("active");
    log("Walking to "+best.name+" ("+bd.toFixed(1)+" m away)",""); }
});

/* ============ boot ============ */
resetSim();
buildModTiles();
log("Decoder is live: position is recovered from the 5 phases alone — ground truth is only drawn for comparison.", "");
log("Confidence is live: it scores module agreement + alias margin on every fix, and every node keeps the score it was dropped with.", "good");
log("Tip: raise Drift to ~5%, turn Loop closure OFF, walk a big loop — watch confidence fall before the error explodes, then revisit a landmark to heal both.", "warn");
requestAnimationFrame(frame);
})();
