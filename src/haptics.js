'use strict';

// Heights are normalized, positions are in the square texture, not screen pixels.
// The CPU and the visible image use exactly the same centered "cover" crop.
const TouchEngine = (() => {
  const materials = [
    ['basalt', '玄武岩', '粗糙'],
    ['ice', '冰玻璃', '光滑'],
    ['amber', '琥珀胶', '黏腻'],
    ['velvet', '灯芯绒', '柔软'],
    ['weave', '碳纤维', '编织'],
    ['water', '水波纹', '波动'],
    ['walnut', '胡桃木', '细涩'],
    ['dots', '硅胶点阵', '弹性'],
    ['custom', '自定义', '浮雕']
  ].map(([id, name, feel]) => ({id, name, feel}));

  const STEP = 5; // ms, 200 samples/s of the *envelope*
  const clamp = x => Math.max(0, Math.min(1, x));
  function uv(x, y, w, h) {
    const size = Math.max(w, h);
    return [clamp(.5+(x-w/2)/size), clamp(.5+(y-h/2)/size)];
  }

  class HeightMap {
    constructor(bytes, size) {
      this.bytes = bytes;
      this.size = size;
    }
    at(u, v) {
      const {size, bytes} = this;
      const x = Math.max(0, Math.min(size-1, u*size-.5));
      const y = Math.max(0, Math.min(size-1, v*size-.5));
      const i = Math.min(size-2, Math.floor(x)), j = Math.min(size-2, Math.floor(y));
      const k = i+j*size, dx = x-i, dy = y-j;
      return ((1-dy)*((1-dx)*bytes[k]+dx*bytes[k+1]) +
        dy*((1-dx)*bytes[k+size]+dx*bytes[k+size+1]))/255;
    }
  }

  // Estimate the repetition rate of the sampled envelope only for a clear period.
  // This value is diagnostic. It never controls sample gain or playback speed.
  function frequency(values) {
    const n = values.length, rate = 1000/STEP;
    if (n < 16) return null;
    const mean = values.reduce((a,b)=>a+b,0)/n;
    const v = values.map(x=>x-mean);
    if (v.reduce((a,b)=>a+b*b,0)/n < .000025) return 0;
    let prev=1, before=1;
    for (let lag=1; lag<=Math.floor(n/2)+1; lag++) {
      let product=0, energy=0;
      for (let i=lag; i<n; i++) {
        product+=v[i]*v[i-lag];
        energy+=v[i]**2+v[i-lag]**2;
      }
      const corr = energy ? 2*product/energy : 0;
      if (lag>=5 && prev>.65 && prev>before && prev>=corr) {
        const offset=.5*(before-corr)/(before-2*prev+corr);
        return rate/(lag-1+offset);
      }
      before=prev;
      prev=corr;
    }
    return null;
  }

  class Stroke {
    constructor(map) {
      this.map=map;
      this.last=null;
      this.next=0;
      this.history=[];
      this.pending=[];
      this.error=.5;
    }
    sample(x,y,gain) {
      // The only amplitude law: A(t) = gain * u(r(t)).
      const amplitude=clamp(gain)*this.map.at(x,y);
      this.history.push(amplitude);
      this.pending.push(amplitude);
    }
    trace(x,y,time,gain) {
      const p=this.last;
      if (p && time < p.time) return;
      this.last={x,y,time};
      if (!p || time-p.time>100) {
        // Do not draw a slow fictional stroke across an input gap.
        this.pending.length=0;
        this.history.length=0;
        this.error=.5;
        this.next=time;
      }
      // Interpolate timestamped positions BEFORE looking up height. Interpolating
      // two heights instead would miss every ridge between two equal endpoints.
      while (this.next<=time) {
        const a=p && time>p.time ? clamp((this.next-p.time)/(time-p.time)) : 1;
        const u=p ? p.x+(x-p.x)*a : x;
        const v=p ? p.y+(y-p.y)*a : y;
        this.sample(u,v,gain);
        this.next+=STEP;
      }
      const count=1000/STEP;
      if (this.history.length>count) this.history.splice(0,this.history.length-count);
    }
    take(direct) {
      // Short, bounded packets. No looping or free-running oscillator.
      if (this.pending.length < (direct ? 4 : 8)) return null;
      const samples=this.pending.splice(0);
      if (direct) {
        return {step:STEP, values:samples.map(a=>Math.round(255*a))};
      }
      // On/off motor: 10 ms pulse-density modulation with carried error.
      if (samples.length%2) this.pending.push(samples.pop());
      const values=[];
      for (let i=0; i<samples.length; i+=2) {
        this.error+=(samples[i]+samples[i+1])/2;
        const bit=this.error>=1 ? 1 : 0;
        values.push(255*bit);
        this.error-=bit;
      }
      return {step:STEP*2,values};
    }
  }

  function pattern({step,values}) {
    // Web Vibration API begins with ON, even when the first run is a pause.
    const runs=[0];
    for (const v of values) {
      if (Boolean(v) === Boolean(runs.length%2)) runs[runs.length-1]+=step;
      else runs.push(step);
    }
    if (runs.length%2===0) runs.pop();
    return runs;
  }

  return {materials, HeightMap, uv, Stroke, clamp, STEP, frequency, pattern};
})();
if (typeof module !== 'undefined') module.exports = TouchEngine;
