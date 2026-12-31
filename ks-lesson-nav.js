/* ks-lesson-nav.js — sommaire cliquable + barre de progression de lecture
   pour les pages de cours (blocs .card avec .card-title dans .wrap). */
(function(){
  'use strict';
  var wrap=document.querySelector('.wrap');
  if(!wrap) return;
  var cards=[].slice.call(wrap.querySelectorAll(':scope > .card')).filter(function(c){return c.querySelector('.card-title');});
  if(cards.length<3) return;

  var css=document.createElement('style');
  css.textContent=
   '.ksln-bar{position:fixed;left:0;top:0;height:3px;width:0;background:var(--gold);z-index:300;transition:width .12s linear;pointer-events:none}'+
   '.ksln{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}'+
   '.ksln a{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:99px;border:1.5px solid var(--bd2);background:var(--surf);color:var(--t);font-size:12.5px;font-weight:600;text-decoration:none;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
   '.ksln a:hover,.ksln a:focus-visible{border-color:var(--gold);background:var(--goldbg)}'+
   '.ksln a.on{border-color:var(--gold);background:var(--goldbg);color:var(--gold-text)}'+
   '.ksln-n{display:inline-block;min-width:18px;height:18px;line-height:18px;text-align:center;border-radius:50%;background:var(--goldbg);color:var(--gold-text);font-size:11px;font-weight:800}'+
   '.wrap > .card{scroll-margin-top:76px}'+
   '@media (prefers-reduced-motion:reduce){.ksln-bar{transition:none}}';
  document.head.appendChild(css);

  var bar=document.createElement('div'); bar.className='ksln-bar'; bar.setAttribute('aria-hidden','true');
  document.body.appendChild(bar);

  var nav=document.createElement('nav'); nav.className='ksln'; nav.setAttribute('aria-label','Sommaire de la leçon');
  var links=cards.map(function(c,i){
    var t=c.querySelector('.card-title');
    var label=(t.textContent||'').replace(/\s+/g,' ').trim();
    if(label.length>34) label=label.slice(0,32)+'…';
    if(!c.id) c.id='ksln-'+(i+1);
    var a=document.createElement('a'); a.href='#'+c.id;
    a.innerHTML='<span class="ksln-n">'+(i+1)+'</span><span></span>';
    a.lastChild.textContent=label;
    a.addEventListener('click',function(e){
      e.preventDefault();
      c.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
    });
    nav.appendChild(a); return a;
  });
  wrap.insertBefore(nav,cards[0]);

  function upd(){
    var h=document.documentElement.scrollHeight-innerHeight;
    bar.style.width=(h>0?Math.min(100,scrollY/h*100):0)+'%';
    var cur=0,y=innerHeight*0.35;
    cards.forEach(function(c,i){ if(c.getBoundingClientRect().top<y) cur=i; });
    links.forEach(function(a,i){ a.classList.toggle('on',i===cur); });
  }
  addEventListener('scroll',upd,{passive:true}); addEventListener('resize',upd); upd();
})();
