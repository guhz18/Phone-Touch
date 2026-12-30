'use strict';
const assert=require('node:assert/strict');
const {Stroke, HeightMap, uv, frequency, pattern, STEP}=require('../src/haptics.js');
const near=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<=tol, a+' != '+b);

// Bilinear interpolation and centered cover-crop in portrait and landscape.
const ramp=new HeightMap(Uint8Array.from([0,255,0,255]),2);
near(ramp.at(.25,.3),0);
near(ramp.at(.5,.5),.5);
near(ramp.at(.75,1),1);
assert.deepEqual(uv(0,0,300,600),[.25,0]);
assert.deepEqual(uv(600,300,600,300),[1,.75]);

// Same height gives the same amplitude regardless of speed, slope and label.
const line=new Stroke(ramp);
line.trace(.25,.5,0,1);
line.trace(.75,.5,20,1);
assert.deepEqual(line.take(true),{step:5,values:[0,64,128,191,255]});
line.trace(.25,.5,60,.5);
assert.deepEqual(line.take(true).values,[112,96,80,64,48,32,16,0]);
line.trace(.75,.5,120,0);
assert(line.take(true).values.every(a=>a===0));

// The whole path must be looked up, including a thin ridge *between* events.
const ridge=new Stroke({at:x=>Math.abs(x-.5)<.03?1:0});
ridge.trace(0,0,0,1);ridge.trace(1,0,40,1);
assert.deepEqual(ridge.take(true).values,[0,0,0,0,255,0,0,0,0]);
ridge.trace(.2,0,1200,1);
assert.equal(ridge.history.length,1);

// 20 vertical periods across the square; simulated nonuniform pointer events.
const side=320;
const plane=new HeightMap(Uint8Array.from({length:side*side},(_,i)=>
  Math.round(127.5*(1+Math.sin(2*Math.PI*20*(i%side+.5)/side)))),side);
function slide(vx,vy,dt,gain=1) {
  const s=new Stroke(plane), packets=[];
  for (let t=0,i=0;;i++) {
    s.trace(.1+vx*t/1000,.1+vy*t/1000,t,gain);
    const out=s.take(true);
    if (out) packets.push(...out.values);
    if (t===1000) break;
    t=Math.min(1000,t+dt[i%dt.length]);
  }
  for (let i=0;i<packets.length;i++) {
    const expected=gain*plane.at(.1+vx*i*STEP/1000,.1+vy*i*STEP/1000);
    near(packets[i]/255,expected,.5/255+1e-7);
  }
  return {samples:s.history,hz:frequency(s.history),packets};
}
for(const [vx,vy,hz] of [[.25,0,5],[.50,0,10],[.25,.4,5],[0,.5,0]]) {
  const a=slide(vx,vy,[8,19,11,22]);
  const b=slide(vx,vy,[25]);
  near(a.hz,hz,.1);
  near(b.hz,hz,.1);
  for(let i=0;i<a.samples.length;i++) near(a.samples[i],b.samples[i]);
  console.log('v = ('+vx+', '+vy+') widths/s, expected '+hz+' Hz, measured '+a.hz.toFixed(3)+' Hz');
}
const fast=slide(.5,0,[16],.5),slow=slide(.25,0,[16],.5);
for (let i=1;i<100;i++) near(fast.samples[i-1],slow.samples[2*i-1]);

// Pulse density conserves requested duty to within half a binary slot.
for (const gain of [0,.04,.25,.4,.75,1]) {
  const s=new Stroke({at:()=>gain});
  let n=0, on=0;
  for(let t=0;t<2000;t+=STEP) {
    s.trace(t/2000,.3,t,1);
    const p=s.take(false);
    if (!p) continue;
    const runs=pattern(p);
    assert(runs.length%2===1);
    on+=runs.reduce((sum,m,i)=>sum+(i%2?0:m),0);
    n+=p.values.length*p.step;
  }
  near(on,gain*n,5.001);
}
console.log('All path, amplitude, frequency, packet and pulse-density checks passed.');
