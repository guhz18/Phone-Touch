'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const {HeightMap, materials, Stroke, uv, clamp, frequency, pattern, STEP} = TouchEngine;
  const surface = $('surface'), profile = $('profile'), graph = profile.getContext('2d');
  const builtins = materials.slice(0,-1);
  const native = window.PhoneTouchMotor;
  const phone = /Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android';
  const mode = native ? native.mode() : (phone && typeof navigator.vibrate === 'function' ? 'web' : 'preview');
  const available = mode !== 'preview';
  let enabled = true, gain = 0.75, material, map, custom, loadingId = 0;
  let pointer = null, stroke = null, geom, pos, paintId, pendingNotice, motorTimer, showHint;
  let lastButton, moved = false, waitingForTap = mode==='web' && navigator.userActivation && !navigator.userActivation.hasBeenActive;
  const pad = n => String(n).padStart(2,'0');

  function notify(msg) {
    $('notice').textContent = msg;
    $('notice').hidden = false;
    clearTimeout(pendingNotice);
    pendingNotice = setTimeout(() => $('notice').hidden=true, 2500);
  }
  function save() {
    try { localStorage.setItem('phoneTouch1', JSON.stringify({enabled, gain})); } catch {}
  }
  try {
    const prefs = JSON.parse(localStorage.getItem('phoneTouch1'));
    if (prefs && Number.isFinite(prefs.gain)) gain=clamp(prefs.gain);
    if (prefs && typeof prefs.enabled==='boolean') enabled=prefs.enabled;
  } catch {}

  function stopMotor() {
    clearTimeout(motorTimer);
    if (!available) return;
    try {
      if (native) native.stop();
      else if (!navigator.userActivation || navigator.userActivation.hasBeenActive) navigator.vibrate(0);
    } catch {}
  }
  function fire(ms, amplitude) {
    if (!enabled || !gain || !available || document.hidden) return false;
    try {
      if (native) return native.pulse(ms, amplitude);
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
      return navigator.vibrate(ms);
    } catch { return false; }
  }
  function impulse() {
    return fire(Math.round(9+gain*29), Math.round(255*gain));
  }
  function renderControl() {
    $('gain').style.setProperty('--pos', Math.round(gain*100)+'%');
    $('amount').value = Math.round(gain*100)+'%';
    if (!available) {
      $('enable').className = 'preview';
      $('enable').removeAttribute('aria-checked');
      $('enable').removeAttribute('role');
      $('enable').setAttribute('aria-label', CONNECT ? '扫码在手机上体验' : '预览模式说明');
      $('mode').textContent = CONNECT ? '手机体验' : '仅预览';
    } else {
      $('enable').setAttribute('aria-checked', String(enabled));
      $('mode').textContent = '振动反馈';
    }
    $('instruction').textContent = waitingForTap && enabled && gain ? '轻触开启振动' : '滑动感受纹理';
  }
  $('gain').value = Math.round(100*gain);
  $('gain').addEventListener('input', () => {
    gain = $('gain').valueAsNumber/100;
    if (!gain) stopMotor();
    if (gain && !enabled) enabled = true;
    renderControl();
    save();
  });
  $('gain').addEventListener('change', impulse);
  $('enable').onclick = () => {
    if (!available) return openPanel(false);
    enabled = !enabled;
    if (enabled && !gain) {
      gain = .75;
      $('gain').value = 75;
    }
    renderControl();
    save();
    if (enabled) impulse(); else stopMotor();
  };
  if (waitingForTap) {
    const activated = () => {
      if (!navigator.userActivation.hasBeenActive) return;
      waitingForTap = false;
      renderControl();
      for (const type of ['pointerup','click','keydown']) document.removeEventListener(type,activated);
    };
    for (const type of ['pointerup','click','keydown']) document.addEventListener(type, activated);
  }

  // Idle: center cross section. Moving: last second of A(t), on a fixed 0..1 scale.
  function drawSection() {
    if (!map || !geom) return;
    const w = profile.width, h = profile.height, count = 116;
    const {width, height} = geom;
    let points, project;
    if (stroke) {
      const samples=stroke.history;
      const a=samples[samples.length-1];
      const hz=frequency(samples);
      $('readout').textContent='A '+Math.round(a*100)+'%  ·  '+(hz===null?'—':hz.toFixed(1))+' Hz';
      points=Array(1000/STEP-samples.length).fill(0).concat(samples);
      project=z=>h*(.92-.84*z);
    } else {
      points=Array.from({length:count+1},(_,i)=>map.at(...uv(i/count*width,height/2,width,height)));
      const lo=Math.min(...points), hi=Math.max(...points);
      project=z=>h*(.5-(z-(lo+hi)/2)*.68/Math.max(.52,hi-lo));
    }
    graph.clearRect(0,0,w,h);
    const gradient=graph.createLinearGradient(0,0,0,h);
    gradient.addColorStop(0,'rgba(205,254,102,.52)');
    gradient.addColorStop(1,'rgba(205,254,102,0)');
    graph.strokeStyle='#cdfe66';
    graph.lineCap=graph.lineJoin='round';
    graph.lineWidth=3.5;
    graph.beginPath();
    for (let i=0;i<points.length;i++) graph.lineTo(i/(points.length-1)*w,project(points[i]));
    graph.stroke();
    graph.lineTo(w,h); graph.lineTo(0,h); graph.closePath();
    graph.fillStyle=gradient; graph.fill();
    if (stroke) {
      graph.fillStyle='#fff';
      graph.beginPath();graph.arc(w-6,project(points[points.length-1]),6,0,Math.PI*2);graph.fill();
    }
  }
  function paint() {
    paintId = 0;
    if (!stroke) return;
    const {x,y} = pos;
    $('cursor').style.transform='translate3d('+(x-28)+'px,'+(y-28)+'px,0)';
    $('halo').style.transform='translate3d('+(x-170)+'px,'+(y-170)+'px,0)';
    drawSection();
  }
  function track(x, y, time) {
    x = clamp(x/geom.width)*geom.width;
    y = clamp(y/geom.height)*geom.height;
    if (stroke.last) {
      if (pos.x===x && pos.y===y) return;
      moved=true;
    }
    pos = {x,y};
    stroke.trace(...uv(x,y,geom.width,geom.height),time,gain);
    if (!paintId) paintId = requestAnimationFrame(paint);
  }
  function start(id, x, y, now) {
    if (!map || pointer !== null) return false;
    geom = surface.getBoundingClientRect();
    pointer=id;
    moved=false;
    clearTimeout(showHint);
    stopMotor();
    stroke = new Stroke(map);
    surface.classList.remove('explored');
    surface.classList.add('active');
    track(x,y,now);
    return true;
  }
  function drive() {
    if (!stroke || !moved) return;
    const packet=stroke.take(mode==='direct');
    if (!packet || !enabled || !gain || !available || document.hidden) return;
    if (native) {
      native.wave(packet.values.join(','),packet.step);
    } else if (!waitingForTap) {
      // Keep the envelope independent of platform support.
      try { navigator.vibrate(pattern(packet)); } catch {}
    }
  }
  function end() {
    stopMotor();
    if (pointer===null) return;
    if (moved && map) drawSection();
    pointer = stroke = null;
    surface.classList.remove('active');
    surface.classList.toggle('explored', moved);
    if (moved) showHint=setTimeout(()=>{
      surface.classList.remove('explored');
      drawSection();
    },2200);
    else drawSection();
  }
  surface.onpointerdown = e => {
    if (e.button!==0 || !e.isPrimary) return;
    const r = surface.getBoundingClientRect();
    if (start(e.pointerId,e.clientX-r.left,e.clientY-r.top,e.timeStamp)) {
      surface.setPointerCapture(e.pointerId);
    }
  };
  surface.onpointermove = e => {
    if (pointer!==e.pointerId) return;
    if (e.clientX<geom.left || e.clientX>geom.right || e.clientY<geom.top || e.clientY>geom.bottom) {
      end(); return;
    }
    const batch = e.getCoalescedEvents?.();
    for (const p of batch?.length ? batch : [e]) {
      track(p.clientX-geom.left,p.clientY-geom.top,p.timeStamp);
    }
    drive();
  };
  surface.onpointerup = e => {
    if (pointer!==e.pointerId) return;
    const first = waitingForTap;
    end();
    if (first && enabled && gain) {
      waitingForTap=false;
      renderControl();
      if (impulse()) notify('振动已开启，滑动体验纹理');
    }
  };
  surface.onlostpointercapture = surface.onpointercancel = e => {
    if (pointer===e.pointerId) end();
  };
  const arrows={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  surface.onkeydown=e=>{
    if (!arrows[e.key] || (pointer!==null && pointer!=='keys')) return;
    e.preventDefault();
    const [dx,dy]=arrows[e.key];
    if (!pointer && !start('keys',surface.clientWidth/2,surface.clientHeight/2,e.timeStamp)) return;
    track(pos.x+dx*9,pos.y+dy*9,e.timeStamp);
    drive();
  };
  surface.onkeyup=e=>{if (pointer==='keys' && arrows[e.key]) end();};
  surface.onblur = () => { if (pointer==='keys') end(); };
  window.addEventListener('blur',end);
  window.addEventListener('pagehide',end);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) end();});
  function measure() {
    end();
    geom=surface.getBoundingClientRect();
    drawSection();
  }
  window.addEventListener('resize',measure);
  function zoom(on) {
    document.body.classList.toggle('zoom',on);
    $('focus').setAttribute('aria-expanded',String(on));
    $('focus').setAttribute('aria-label',on?'退出放大':'放大触摸区');
    $('focus').querySelector('use').setAttribute('href',on?'#shrink':'#expand');
    $('focus').blur();
    document.querySelector('header').inert=on;
    document.querySelector('.library').inert=on;
    document.querySelector('.level').inert=on;
    measure();
  }
  $('focus').onclick=()=>zoom(!document.body.classList.contains('zoom'));

  const cache=new Map();
  async function loadMap(mat) {
    if (mat.id==='custom') return custom.map;
    if (cache.has(mat.id)) return cache.get(mat.id);
    const img = new Image();
    img.src=ASSETS[mat.id].height;
    await img.decode();
    const size=img.naturalWidth;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const rgba=ctx.getImageData(0,0,size,size).data;
    const z=new Uint8Array(size*size);
    for(let i=0;i<z.length;i++) z[i]=rgba[4*i];
    const result=new HeightMap(z,size);
    cache.set(mat.id,result);
    return result;
  }
  function photo(mat) {
    return mat.id==='custom' ? custom.photo : ASSETS[mat.id].photo;
  }
  async function pick(mat) {
    end();
    const id=++loadingId;
    try {
      const next=await loadMap(mat);
      if (loadingId!==id) return;
      end();
      material=mat;
      map=next;
      $('photo').src=photo(mat);
      $('name').textContent=mat.name;
      $('type').textContent=mat.feel;
      $('index').textContent=pad(materials.indexOf(mat)+1);
      $('total').textContent=pad($('tiles').children.length);
      for (const button of $('tiles').children) button.setAttribute('aria-pressed',String(button.dataset.id===mat.id));
      clearTimeout(showHint);
      surface.classList.remove('explored');
      measure();
    } catch {
      notify('无法载入纹理，请用新版 Chrome 打开');
    }
  }
  function fillTiles() {
    $('tiles').textContent='';
    for (const mat of custom ? materials : builtins) {
      const b=document.createElement('button');
      b.className='tile';
      b.type='button';
      b.dataset.id=mat.id;
      b.setAttribute('aria-label', mat.name+'，'+mat.feel);
      b.innerHTML='<span class="swatch"><img alt="" draggable="false"><svg class="icon"><use href="#tick"/></svg></span><span class="label"></span>';
      b.querySelector('img').src=photo(mat);
      b.querySelector('.label').textContent=mat.name;
      b.onclick=()=>{
        pick(mat);
        if (surface.getBoundingClientRect().top < -20) surface.scrollIntoView({block:'center'});
      };
      $('tiles').append(b);
    }
  }

  function openPanel(upload) {
    end();
    lastButton=document.activeElement;
    $('guide').hidden=upload;
    $('upload').hidden=!upload;
    $('title').textContent=upload?'导入纹理':'触感体验';
    $('forget').hidden=!custom;
    $('test-result').hidden=true;
    $('shade').hidden=false;
    document.querySelector('.page').inert=true;
    $('dismiss').focus();
  }
  function closePanel() {
    $('shade').hidden=true;
    document.querySelector('.page').inert=false;
    lastButton?.focus({preventScroll:true});
    stopMotor();
  }
  $('info').onclick=()=>openPanel(false);
  $('import').onclick=()=>openPanel(true);
  $('dismiss').onclick=closePanel;
  $('shade').onclick=e=>{if(e.target===$('shade')) closePanel();};
  window.exitPanel=()=>{
    if (!$('shade').hidden) closePanel();
    else if (document.body.classList.contains('zoom')) zoom(false);
    else return false;
    return true;
  };
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && window.exitPanel()) e.preventDefault();
  });
  const tips = {
    preview:['当前仅预览', '此设备或浏览器无法提供手机振动。请在 Android 手机上用 Chrome 打开，或使用支持调幅的原生版。'],
    web:['浏览器 · 脉冲模拟','浏览器将目标振幅转换为疏密不同的短脉冲。先轻触页面，再滑动。若无振感，请确认系统振动已开启，并检查静音和勿扰模式。'],
    direct:['原生 · 硬件调幅','当前马达支持振幅控制。滑动时按高度直接输出 0–255 级振幅序列。'],
    fallback:['原生 · 脉冲模拟','当前马达不支持独立调幅，已用短脉冲的疏密模拟强弱。']
  };
  [$('capability').textContent,$('notes').textContent]=tips[mode];
  $('test').hidden=!available;
  if (CONNECT && !phone && !native) {
    $('qr').hidden=false;
    $('qr').querySelector('img').src=CONNECT.image;
    $('qr').querySelector('small').textContent=CONNECT.url;
    if (location.hash==='#phone') openPanel(false);
  }
  $('test').onclick=()=>{
    stopMotor();
    $('test-result').hidden=false;
    if (!enabled || !gain) {
      $('test-result').textContent='请先打开振动反馈，并将强度调到 0% 以上。';
      return;
    }
    const accepted=fire(42,80);
    if (accepted) motorTimer=setTimeout(()=>fire(92,205),165);
    $('test-result').textContent=accepted ? '已请求两次振动，请确认手机是否有振感。' : '振动请求未获响应，请检查设备设置。';
  };
  $('select').onclick=()=>{
    closePanel();
    $('file').click();
  };
  $('forget').onclick=()=>{
    custom=null;
    fillTiles();
    pick(material===materials[8]?materials[0]:material);
    closePanel();
  };
  $('file').onchange=async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if (!file) return;
    if (file.size>12*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) {
      notify('请选择 12 MB 以内的 PNG、JPEG 或 WebP'); return;
    }
    const url=URL.createObjectURL(file);
    try {
      const image=new Image();
      image.src=url;
      await image.decode();
      const w=image.naturalWidth, h=image.naturalHeight;
      const d=Math.min(w,h);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=820;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#000'; ctx.fillRect(0,0,820,820);
      ctx.drawImage(image,(w-d)/2,(h-d)/2,d,d,0,0,820,820);
      const preview=canvas.toDataURL('image/webp',.84);
      const n=320;
      ctx.drawImage(canvas,0,0,n,n);
      const px=ctx.getImageData(0,0,n,n).data;
      const z=new Uint8Array(n*n);
      for(let i=0;i<z.length;i++) z[i]=Math.round(.2126*px[4*i]+.7152*px[4*i+1]+.0722*px[4*i+2]);
      custom={map:new HeightMap(z,n),photo:preview};
      fillTiles();
      pick(materials[8]);
      surface.scrollIntoView({block:'center'});
    } catch { notify('读取图片失败，请换一张图片'); }
    finally { URL.revokeObjectURL(url); }
  };
  renderControl();
  fillTiles();
  pick(materials[0]);
})();
