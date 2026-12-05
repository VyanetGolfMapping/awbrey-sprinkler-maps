/* Shared pan/zoom D-pad for Awbrey Glen hole pages.
   Each page exposes window.HoleMap (see the navpad-hook in the page script). */
(function(){
  const LS='vyanet-navpad-open';
  const STEP=0.15;
  const ZOOM_IN=1.45;
  const MIN_ZOOM=0.02;
  const MAX_ZOOM=20;
  const ANIM=180;
  const HOLD_DELAY=300;
  const HOLD_REPEAT=140;

  const $id=id=>document.getElementById(id);

  function map(){return window.HoleMap||null}

  function contentBox(){
    const M=map();
    const view=(M&&M.view)||$id('view')||document.body;
    const top=((M&&M.barH)?M.barH():($id('bar')||{}).offsetHeight||0)+6;
    const bot=((M&&M.footH)?M.footH():($id('foot')||{}).offsetHeight||0)+6;
    const w=view.clientWidth||innerWidth;
    const h=(view.clientHeight||innerHeight)-top-bot;
    return {x:0,y:top,w,h};
  }

  function clamp(tx,ty,sc,w,h,box){
    const iw=w*sc, ih=h*sc;
    let ntx=tx, nty=ty;
    if(iw<=box.w) ntx=(box.w-iw)/2+box.x;
    else ntx=Math.min(box.x, Math.max(box.x+box.w-iw, tx));
    if(ih<=box.h) nty=box.y+(box.h-ih)/2;
    else nty=Math.min(box.y, Math.max(box.y+box.h-ih, ty));
    return {tx:ntx,ty:nty};
  }

  function fitScale(){
    const M=map(); if(!M) return MIN_ZOOM;
    const {w,h}=M.mapSize();
    const box=contentBox();
    return Math.min(box.w/w, box.h/h)*0.96;
  }

  let anim=null;
  function cancelAnim(){ if(anim){cancelAnimationFrame(anim);anim=null} }

  function animateTo(ntx,nty,nsc){
    const M=map(); if(!M) return;
    cancelAnim();
    const s0=M.sc, x0=M.tx, y0=M.ty, t0=performance.now();
    if(Math.abs(ntx-x0)<0.4&&Math.abs(nty-y0)<0.4&&Math.abs(nsc-s0)<1e-4){
      M.sc=nsc; M.tx=ntx; M.ty=nty; M.apply(); return;
    }
    function frame(t){
      const u=Math.min(1,(t-t0)/ANIM);
      const e=1-(1-u)*(1-u);
      M.sc=s0+(nsc-s0)*e;
      M.tx=x0+(ntx-x0)*e;
      M.ty=y0+(nty-y0)*e;
      M.apply();
      if(u<1) anim=requestAnimationFrame(frame);
      else anim=null;
    }
    anim=requestAnimationFrame(frame);
  }

  function lightboxEl(){return $id('lb')||$id('dlb')}
  function lightboxOpen(){
    const el=lightboxEl();
    if(!el) return false;
    const d=getComputedStyle(el).display;
    return d!=='none';
  }
  function lightboxImg(){
    const el=lightboxEl();
    return el?el.querySelector('img'):null;
  }

  let lb={sc:1,tx:0,ty:0};
  function applyLb(){
    const im=lightboxImg();
    if(!im) return;
    im.style.transformOrigin='center center';
    im.style.transition='transform 180ms ease-out';
    im.style.transform=`translate(${lb.tx}px,${lb.ty}px) scale(${lb.sc})`;
  }
  function resetLb(){
    lb={sc:1,tx:0,ty:0};
    const im=lightboxImg();
    if(im){im.style.transform='';im.style.transition='';}
  }
  function clampLb(tx,ty,sc){
    const im=lightboxImg(); if(!im) return {tx:0,ty:0};
    const r=im.getBoundingClientRect();
    // current visual size is r; unscaled size ≈ r / current sc (approx after transform)
    const vw=innerWidth, vh=innerHeight;
    const iw=(r.width/Math.max(0.001,lb.sc))*sc;
    const ih=(r.height/Math.max(0.001,lb.sc))*sc;
    let ntx=tx, nty=ty;
    const slackX=Math.max(0,(iw-vw)/2);
    const slackY=Math.max(0,(ih-vh)/2);
    ntx=Math.max(-slackX, Math.min(slackX, tx));
    nty=Math.max(-slackY, Math.min(slackY, ty));
    return {tx:ntx,ty:nty};
  }
  function panLb(dx,dy){
    if(lb.sc<=1.02){
      lb.sc=Math.min(MAX_ZOOM, lb.sc*ZOOM_IN);
    }
    const end=clampLb(lb.tx+dx, lb.ty+dy, lb.sc);
    lb.tx=end.tx; lb.ty=end.ty;
    applyLb();
  }
  function zoomLb(f){
    const ns=Math.max(1, Math.min(MAX_ZOOM, lb.sc*f));
    const k=ns/lb.sc;
    lb.sc=ns;
    const end=clampLb(lb.tx*k, lb.ty*k, lb.sc);
    lb.tx=end.tx; lb.ty=end.ty;
    if(lb.sc<=1.02) resetLb(); else applyLb();
  }

  function onDroneTab(){
    const M=map();
    return !!(M && M.cur==='drone' && !lightboxOpen());
  }
  function on3d(){
    const M=map();
    return !!(M && M.cur==='3d' && !lightboxOpen());
  }

  function pan3d(dirX,dirY){
    const M=map(); if(!M||!M.cam) return;
    const C=M.cam;
    if(dirX) C.a+=dirX*0.18;
    if(dirY) C.tilt=Math.max(.12, Math.min(1.05, C.tilt+dirY*0.08));
    M.draw3d();
  }
  function zoom3d(f){
    const M=map(); if(!M||!M.cam) return;
    M.cam.dist=Math.max(25, Math.min(4000, M.cam.dist/f));
    M.draw3d();
  }

  function panMap(dxv, dyv){
    const M=map(); if(!M) return;
    if(lightboxOpen()){
      panLb(dxv, dyv);
      return;
    }
    if(on3d()){
      // Right/left rotate the camera; up/down tilt toward the horizon or overhead.
      const dirX = dxv===0?0:(dxv>0?1:-1);
      const dirY = dyv===0?0:(dyv>0?1:-1);
      pan3d(-dirX, -dirY);
      return;
    }
    if(onDroneTab()) return;

    const {w,h}=M.mapSize();
    const box=contentBox();
    let sc=M.sc, tx=M.tx, ty=M.ty;
    const trial=clamp(tx+dxv, ty+dyv, sc, w, h, box);
    const dead=Math.abs(trial.tx-tx)<0.5 && Math.abs(trial.ty-ty)<0.5;
    if(dead && (dxv||dyv)){
      const cx=box.x+box.w/2, cy=box.y+box.h/2;
      const ns=Math.min(MAX_ZOOM, sc*ZOOM_IN);
      const f=ns/sc;
      tx=cx-(cx-tx)*f;
      ty=cy-(cy-ty)*f;
      sc=ns;
    }
    const end=clamp(tx+dxv, ty+dyv, sc, w, h, box);
    animateTo(end.tx, end.ty, sc);
  }

  function zoomBy(f){
    if(lightboxOpen()){ zoomLb(f); return; }
    if(on3d()){ zoom3d(f); return; }
    if(onDroneTab()) return;
    const M=map(); if(!M) return;
    const box=contentBox();
    const {w,h}=M.mapSize();
    const min=Math.max(MIN_ZOOM, fitScale()*0.98);
    const cx=box.x+box.w/2, cy=box.y+box.h/2;
    let sc=M.sc, tx=M.tx, ty=M.ty;
    const ns=Math.max(min, Math.min(MAX_ZOOM, sc*f));
    const k=ns/sc;
    tx=cx-(cx-tx)*k;
    ty=cy-(cy-ty)*k;
    sc=ns;
    const end=clamp(tx, ty, sc, w, h, box);
    animateTo(end.tx, end.ty, sc);
  }

  function resetView(){
    if(lightboxOpen()){ resetLb(); return; }
    if(on3d()){ const M=map(); if(M&&M.reset3d) M.reset3d(); return; }
    if(onDroneTab()) return;
    const M=map(); if(M&&M.fitCurrent) M.fitCurrent();
  }

  function action(name){
    const box=lightboxOpen()?{w:innerWidth,h:innerHeight}:contentBox();
    const sx=STEP*(box.w||innerWidth);
    const sy=STEP*(box.h||innerHeight);
    if(name==='left') panMap(sx,0);       // reveal the left / move image right
    else if(name==='right') panMap(-sx,0);
    else if(name==='up') panMap(0,sy);    // reveal the top / move image down
    else if(name==='down') panMap(0,-sy);
    else if(name==='zin') zoomBy(ZOOM_IN);
    else if(name==='zout') zoomBy(1/ZOOM_IN);
    else if(name==='reset') resetView();
  }

  // Cancel in-flight pad animation when the user starts a finger/mouse drag on the map.
  document.addEventListener('pointerdown',e=>{
    const root=$id('navpad');
    if(root&&root.contains(e.target)) return;
    cancelAnim();
  },{capture:true});

  function bindHold(btn, name){
    let t=null, r=null;
    const start=e=>{
      e.preventDefault();
      e.stopPropagation();
      action(name);
      t=setTimeout(()=>{ r=setInterval(()=>action(name), HOLD_REPEAT); }, HOLD_DELAY);
    };
    const stop=()=>{ if(t) clearTimeout(t); if(r) clearInterval(r); t=r=null; };
    btn.addEventListener('pointerdown',start);
    btn.addEventListener('pointerup',stop);
    btn.addEventListener('pointercancel',stop);
    btn.addEventListener('lostpointercapture',stop);
    btn.addEventListener('pointerleave',e=>{ if(e.buttons) stop(); });
    btn.addEventListener('contextmenu',e=>e.preventDefault());
  }

  const ICONS={
    toggle:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M12 3.5v4.2M12 16.3v4.2M3.5 12h4.2M16.3 12h4.2"/><path d="M12 3.5l-2.1 2.2M12 3.5l2.1 2.2M12 20.5l-2.1-2.2M12 20.5l2.1-2.2M3.5 12l2.2-2.1M3.5 12l2.2 2.1M20.5 12l-2.2-2.1M20.5 12l-2.2 2.1"/></svg>',
    up:'<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/></svg>',
    down:'<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v13M6.5 12.5 12 18l5.5-5.5"/></svg>',
    left:'<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H6M11.5 6.5 6 12l5.5 5.5"/></svg>',
    right:'<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13M12.5 6.5 18 12l-5.5 5.5"/></svg>',
    reset:'<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 4v2.4M12 17.6V20M4 12h2.4M17.6 12H20"/></svg>'
  };

  function position(){
    const root=$id('navpad'); if(!root) return;
    const foot=$id('foot');
    const h=(foot?foot.offsetHeight:0)+8;
    root.style.bottom=h+'px';
  }

  function isOpen(){
    const root=$id('navpad');
    return !!(root && root.classList.contains('open'));
  }

  function setOpen(on){
    const root=$id('navpad'); if(!root) return;
    root.classList.toggle('open', on);
    const t=root.querySelector('.navpad-toggle');
    if(t) t.setAttribute('aria-pressed', on?'true':'false');
    try{ localStorage.setItem(LS, on?'1':'0'); }catch(e){}
  }

  function sync(){
    const root=$id('navpad'); if(!root) return;
    root.classList.toggle('hidden', onDroneTab());
    // Raise above the lightbox when it is open.
    root.style.zIndex=lightboxOpen()?'25':'12';
    if(!lightboxOpen() && lb.sc!==1) resetLb();
    position();
  }

  function mount(){
    if($id('navpad')) return;
    if(!map() && !$id('view')) return;
    const root=document.createElement('div');
    root.id='navpad';
    root.innerHTML=
      `<button type="button" class="navpad-toggle" aria-label="Show or hide the arrow pad" aria-pressed="false">${ICONS.toggle}</button>`+
      `<div class="navpad-pad" role="group" aria-label="Pan and zoom">`+
        `<div class="navpad-grid">`+
          `<span></span><button type="button" data-act="up" aria-label="Pan up">${ICONS.up}</button><span></span>`+
          `<button type="button" data-act="left" aria-label="Pan left">${ICONS.left}</button>`+
          `<button type="button" data-act="reset" aria-label="Fit to view">${ICONS.reset}</button>`+
          `<button type="button" data-act="right" aria-label="Pan right">${ICONS.right}</button>`+
          `<span></span><button type="button" data-act="down" aria-label="Pan down">${ICONS.down}</button><span></span>`+
        `</div>`+
        `<div class="navpad-zoom">`+
          `<button type="button" data-act="zin" aria-label="Zoom in">+</button>`+
          `<button type="button" data-act="zout" aria-label="Zoom out">&minus;</button>`+
        `</div>`+
      `</div>`;
    document.body.appendChild(root);

    const toggle=root.querySelector('.navpad-toggle');
    toggle.addEventListener('click',e=>{
      e.preventDefault(); e.stopPropagation();
      setOpen(!isOpen());
    });
    toggle.addEventListener('pointerdown',e=>e.stopPropagation());

    root.querySelectorAll('[data-act]').forEach(btn=>bindHold(btn, btn.getAttribute('data-act')));

    let want=true;
    try{ const v=localStorage.getItem(LS); if(v==='0') want=false; if(v==='1') want=true; }catch(e){}
    setOpen(want);
    position();
    sync();

    window.addEventListener('resize',position);
    const foot=$id('foot');
    if(foot && typeof ResizeObserver==='function'){
      new ResizeObserver(position).observe(foot);
    }
    const lbEl=lightboxEl();
    if(lbEl && typeof MutationObserver==='function'){
      new MutationObserver(()=>{ if(!lightboxOpen()) resetLb(); sync(); }).observe(lbEl,{attributes:true,attributeFilter:['style','class']});
      const im=lightboxImg();
      if(im) new MutationObserver(()=>resetLb()).observe(im,{attributes:true,attributeFilter:['src']});
    }
  }

  function typingTarget(el){
    if(!el) return false;
    const tag=(el.tagName||'').toLowerCase();
    if(tag==='input'||tag==='textarea'||tag==='select') return true;
    if(el.isContentEditable) return true;
    return false;
  }

  document.addEventListener('keydown',e=>{
    if(typingTarget(e.target)) return;
    if(e.altKey||e.metaKey||e.ctrlKey) return;
    // Let existing lightbox / drone-gallery handlers keep left/right for next/prev photos.
    if(lightboxOpen() || onDroneTab()) return;
    const keys={
      ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down',
      '+':'zin', '=':'zin', '-':'zout', '_':'zout', '0':'reset'
    };
    const name=keys[e.key];
    if(!name) return;
    e.preventDefault();
    action(name);
  });

  window.NavPad={sync, setOpen, action, position, mount};

  function start(){
    if(map()||$id('view')) mount();
    else document.addEventListener('DOMContentLoaded',()=>{ if(map()||$id('view')) mount(); });
  }
  start();
})();
