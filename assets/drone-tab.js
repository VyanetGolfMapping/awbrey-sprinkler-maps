/* Drone tab: videos and/or stills from D.drone / D.droneVideos / DRONE.
   Add a video: put a web-friendly MP4 (and optional poster JPG) in assets/holeN/,
   then add {src, poster, cap} to D.droneVideos (or D.drone.videos). Stills go in
   D.drone as {src, thumb, cap}. Empty lists show "Drone footage coming soon". */
window.DroneTab=(function(){
  const $=id=>document.getElementById(id);
  let built=false, lbI=0, stillList=[];

  function stills(){
    const raw=(typeof DRONE!=='undefined'&&Array.isArray(DRONE)&&DRONE.length)?DRONE
      :(typeof D!=='undefined'&&D.drone&&Array.isArray(D.drone)?D.drone
      :(typeof D!=='undefined'&&D.drone&&Array.isArray(D.drone.stills)?D.drone.stills:[]));
    return raw.map((p,i)=>({
      src:p.src||p.full||'',
      thumb:p.thumb||p.th||p.src||p.full||'',
      cap:p.cap||p.name||('Photo '+(i+1)),
      name:p.name||''
    })).filter(p=>p.src);
  }
  function videos(){
    const raw=(typeof D!=='undefined'&&Array.isArray(D.droneVideos)?D.droneVideos
      :(typeof D!=='undefined'&&D.drone&&Array.isArray(D.drone.videos)?D.drone.videos:[]));
    return raw.map(v=>({
      src:v.src||v.url||'',
      poster:v.poster||'',
      cap:v.cap||v.name||'Drone video',
      type:v.type||'video/mp4'
    })).filter(v=>v.src);
  }
  function note(){
    if(typeof D==='undefined')return '';
    return D.droneNote||(D.drone&&D.drone.note)||'';
  }

  function ensureDom(){
    if(!$('drone')){
      const d=document.createElement('div');d.id='drone';
      d.innerHTML='<div id="droneInner"></div>';
      const foot=$('foot'); (foot&&foot.parentNode)?foot.parentNode.insertBefore(d,foot):document.body.appendChild(d);
    }
    if(!$('droneInner')&&$('drone')){
      const inner=document.createElement('div');inner.id='droneInner';$('drone').appendChild(inner);
    }
    if(!$('lb')){
      const lb=document.createElement('div');lb.id='lb';
      lb.innerHTML='<img id="lbImg" alt=""><div class="cap" id="lbCap"></div>'
        +'<button class="x" id="lbX" aria-label="Close">&times;</button>'
        +'<button class="pv" id="lbP" aria-label="Previous">&#8249;</button>'
        +'<button class="nx" id="lbN" aria-label="Next">&#8250;</button>';
      document.body.appendChild(lb);
    }
  }

  function openLb(i){
    if(!stillList.length)return;
    lbI=(i+stillList.length)%stillList.length;
    const p=stillList[lbI];
    const img=$('lbImg');
    if(img){img.style.transform='';img.src=p.src}
    const cap=[(lbI+1)+' / '+stillList.length, p.name, p.cap].filter(Boolean);
    // Avoid "name: name" when cap already includes the name
    const capText=(p.name&&p.cap&&p.cap!==p.name)?((lbI+1)+' / '+stillList.length+' · '+p.name+': '+p.cap)
      :((lbI+1)+' / '+stillList.length+' · '+(p.cap||p.name||''));
    if($('lbCap'))$('lbCap').textContent=capText;
    const box=$('lb'); if(box){box.style.display='flex'}
    hashPhoto();
  }
  function closeLb(){
    const box=$('lb'); if(box)box.style.display='none';
    hashPhoto(true);
  }
  function lbOpen(){
    const box=$('lb'); return !!(box&&box.style.display&&box.style.display!=='none');
  }
  function hashPhoto(closing){
    if(typeof hashSave==='function'){
      // hole 10 style: &p=N when a still is open
      try{hashSave()}catch(e){}
    }
    if(typeof history==='undefined'||typeof cur==='undefined'||cur!=='drone')return;
    // hashSave in the page does not know p; append if lightbox is open
    if(!closing&&lbOpen()){
      const href=location.hash||'#v=drone';
      if(!/[?&]p=/.test(href)) history.replaceState(null,'',href+'&p='+(lbI+1));
      else history.replaceState(null,'',href.replace(/([?&]p=)\d+/,'$1'+(lbI+1)));
    }
  }

  function bindLb(){
    const box=$('lb'); if(!box||box.dataset.bound)return;
    box.dataset.bound='1';
    const x=$('lbX'),p=$('lbP'),n=$('lbN');
    if(x)x.onclick=closeLb;
    if(p)p.onclick=e=>{e.stopPropagation();openLb(lbI-1)};
    if(n)n.onclick=e=>{e.stopPropagation();openLb(lbI+1)};
    box.addEventListener('click',e=>{if(e.target.id==='lb')closeLb()});
    document.addEventListener('keydown',e=>{
      if(!lbOpen())return;
      if(e.key==='Escape')closeLb();
      if(e.key==='ArrowLeft')openLb(lbI-1);
      if(e.key==='ArrowRight')openLb(lbI+1);
    });
    let sx=null;
    box.addEventListener('touchstart',e=>{if(e.touches.length===1)sx=e.touches[0].clientX},{passive:true});
    box.addEventListener('touchend',e=>{
      if(sx===null)return;
      const dx=e.changedTouches[0].clientX-sx; sx=null;
      if(Math.abs(dx)>50)openLb(lbI+(dx<0?1:-1));
    },{passive:true});
  }

  function build(){
    ensureDom(); bindLb();
    const inner=$('droneInner'); if(!inner)return;
    stillList=stills();
    const vids=videos();
    const bits=[];
    const n=note();
    if(n) bits.push('<p class="drone-note">'+n+'</p>');
    if(vids.length){
      bits.push('<div class="drone-videos">'+vids.map(v=>{
        const poster=v.poster?` poster="${v.poster}"`:'';
        const cap=v.cap?`<div class="vcap">${v.cap}</div>`:'';
        return `<div class="drone-vid"><video controls playsinline preload="metadata"${poster} src="${v.src}"></video>${cap}</div>`;
      }).join('')+'</div>');
    }
    if(stillList.length){
      bits.push('<div class="drone-stills">'+stillList.map((p,i)=>{
        const label=(p.name&&p.cap&&p.cap!==p.name)?(p.name+': '+p.cap): (p.cap||p.name);
        return `<figure tabindex="0" data-i="${i}"><img loading="lazy" src="${p.thumb}" alt="${label}"><figcaption><b>${i+1}.</b> ${label}</figcaption></figure>`;
      }).join('')+'</div>');
    }
    if(!vids.length&&!stillList.length){
      bits.push('<div class="drone-soon"><div class="mark" aria-hidden="true">▶</div><h2>Drone footage coming soon</h2><p>Video and still photos of this hole will appear here when they are ready.</p></div>');
    }
    inner.innerHTML=bits.join('');
    inner.querySelectorAll('.drone-stills figure').forEach(f=>{
      const i=+f.dataset.i;
      f.onclick=()=>openLb(i);
      f.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openLb(i)}};
    });
    built=true;
  }

  function pauseVideos(){
    document.querySelectorAll('#drone video').forEach(v=>{try{v.pause()}catch(e){}});
  }

  function layout(){
    const d=$('drone'); if(!d)return;
    const bar=($('bar')||{}).offsetHeight||0;
    const foot=($('foot')||{}).offsetHeight||0;
    d.style.top=bar+'px';
    d.style.bottom=foot+'px';
  }

  function show(){
    if(!built)build();
    const d=$('drone'); if(d)d.style.display='block';
    layout();
    // Restore lightbox photo from #v=drone&p=N
    const p=new URLSearchParams((location.hash||'').slice(1));
    const n=+p.get('p');
    if(n>=1&&n<=stillList.length)openLb(n-1);
  }
  function hide(){
    pauseVideos();
    closeLb();
    const d=$('drone'); if(d)d.style.display='none';
  }
  function mount(){
    ensureDom(); bindLb();
    // Build now so a #v=drone landing has content immediately
    if(!built)build();
  }

  return {mount,build,show,hide,layout,pauseVideos,stills,videos,openLb,closeLb,
    get lbI(){return lbI}, get lbOpen(){return lbOpen()}};
})();

/* Hide yellow section boxes on the Photo tab; show them on the map tabs. */
(function(){
  function applySecBoxes(){
    const cur=(window.HoleMap&&typeof HoleMap.cur!=='undefined')?HoleMap.cur:null;
    const photo=cur==='photo'||(!cur&&document.getElementById('v_photo')&&document.getElementById('v_photo').classList.contains('on'));
    const show=cur&&cur!=='photo'&&cur!=='drone'&&cur!=='3d';
    document.body.classList.toggle('tab-photo', !!(photo||cur==='photo'));
    document.body.classList.toggle('tab-sections', !!show);
  }
  function hookSetView(){
    if(typeof setView==='function' && !setView._secBoxes){
      const orig=setView;
      const wrapped=function(){const r=orig.apply(this,arguments);applySecBoxes();return r};
      wrapped._secBoxes=true;
      setView=wrapped;
    }
    applySecBoxes();
  }
  hookSetView();
  if(window.DroneTab){
    const _mount=DroneTab.mount;
    DroneTab.mount=function(){const r=_mount&&_mount.apply(this,arguments);hookSetView();return r};
  }
})();
