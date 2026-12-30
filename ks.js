(function injectPolish(){if(document.getElementById('ks-polish-css'))return;var css=['html{-webkit-text-size-adjust:100%;text-size-adjust:100%;scroll-behavior:smooth}','*{-webkit-tap-highlight-color:transparent}','::selection{background:rgba(201,169,110,.28)}',':focus-visible{outline:3px solid var(--gold-text,#71582B);outline-offset:2px;border-radius:3px}',
'.ks-skip-link{position:absolute;left:8px;top:-48px;background:var(--navy,#0F1B2D);color:#fff;padding:9px 14px;border-radius:8px;font-size:13px;font-weight:700;z-index:99999;text-decoration:none;min-height:24px;display:inline-flex;align-items:center;transition:top .2s}',
'.ks-skip-link:focus,.ks-skip-link:focus-visible{top:8px}','a:focus:not(:focus-visible),button:focus:not(:focus-visible){outline:none}','a:active,button:active,[role="button"]:active,[onclick]:active{','transition:transform .04s ease}','@media(pointer:fine){','::-webkit-scrollbar{width:10px;height:10px}','::-webkit-scrollbar-track{background:transparent}','::-webkit-scrollbar-thumb{background:rgba(140,140,140,.34);','border-radius:8px;border:2px solid transparent;background-clip:padding-box}','::-webkit-scrollbar-thumb:hover{background:rgba(140,140,140,.55);background-clip:padding-box}','}','@media(prefers-reduced-motion:reduce){','*,*::before,*::after{','animation-duration:.001ms!important;animation-iteration-count:1!important;','transition-duration:.001ms!important;scroll-behavior:auto!important}','}',''].join('');var s=document.createElement('style');s.id='ks-polish-css';s.textContent=css;(document.head||document.documentElement).appendChild(s);})();function toggleTheme(){const html=document.documentElement;const isDark=html.getAttribute('data-theme')==='dark';const next=isDark?'light':'dark';html.setAttribute('data-theme',next);try{localStorage.setItem('ks_theme',next);}catch(e){}
document.querySelectorAll('[data-dark-icon]').forEach(el=>{el.setAttribute('data-dark-icon',next);});}
window.ksDarkToggle=toggleTheme;window.toggleDarkGlobal=toggleTheme;function ksGetXP(){try{return parseInt(localStorage.getItem('ks_xp')||'0');}catch(e){return 0;}}
function ksCountUp(el,target,opts){if(!el)return;opts=opts||{};var duration=opts.duration||700;var suffix=opts.suffix||'';var locale=opts.locale||'fr-FR';var prefersReduce=false;try{prefersReduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}
var startTxt=(el.textContent||'').replace(/[^\d-]/g,'');var start=parseInt(startTxt,10)||0;var end=parseInt(target,10)||0;if(start===end||prefersReduce){el.textContent=end.toLocaleString(locale)+suffix;return;}
var t0=performance.now();function step(now){var p=Math.min(1,(now-t0)/duration);var eased=1-Math.pow(1-p,3);var v=Math.round(start+(end-start)*eased);el.textContent=v.toLocaleString(locale)+suffix;if(p<1)requestAnimationFrame(step);}
requestAnimationFrame(step);}
window.ksCountUp=ksCountUp;function ksGetStreak(){try{return parseInt(localStorage.getItem('ks_streak')||'0');}catch(e){return 0;}}
function ksAddXP(n){try{const v=ksGetXP()+n;localStorage.setItem('ks_xp',v);try{const dk='ks_xp_day_'+new Date().toISOString().slice(0,10);localStorage.setItem(dk,String((parseInt(localStorage.getItem(dk)||'0',10)||0)+n));}catch(e){}return v;}catch(e){}}
(function trackBestStreak(){try{var cur=parseInt(localStorage.getItem('ks_streak')||'0')||0;var best=parseInt(localStorage.getItem('ks_beststreak')||'0')||0;if(cur>best)localStorage.setItem('ks_beststreak',String(cur));}catch(e){}})();var KS_FREEZE_MAX=2;function _ksFreezeMonth(){return new Date().toISOString().slice(0,7);}
function ksMaybeRenewFreezes(){try{var m=_ksFreezeMonth();if(localStorage.getItem('ks_freezes_month')!==m){localStorage.setItem('ks_freezes_month',m);localStorage.setItem('ks_freezes_left',String(KS_FREEZE_MAX));}}catch(e){}}
function ksFreezesLeft(){ksMaybeRenewFreezes();try{return parseInt(localStorage.getItem('ks_freezes_left')||String(KS_FREEZE_MAX));}
catch(e){return 0;}}
function ksUseFreeze(){ksMaybeRenewFreezes();var n=ksFreezesLeft();if(n<=0)return false;try{localStorage.setItem('ks_freezes_left',String(n-1));var log=[];try{log=JSON.parse(localStorage.getItem('ks_freezes_used_log')||'[]');}catch(_e){}
log.push({date:new Date().toISOString().slice(0,10),streak:parseInt(localStorage.getItem('ks_streak')||'0')});if(log.length>20)log=log.slice(-20);localStorage.setItem('ks_freezes_used_log',JSON.stringify(log));return true;}catch(e){return false;}}
ksMaybeRenewFreezes();function ksMarkDone(key){try{var wasAlreadyDone=localStorage.getItem(key)==='done';localStorage.setItem(key,'done');var now=Date.now();if(!wasAlreadyDone){localStorage.setItem('ks_first_at_'+key,String(now));}
localStorage.setItem('ks_done_at_'+key,String(now));}catch(e){}}
function ksIsDone(key){try{return localStorage.getItem(key)==='done';}catch(e){return false;}}
function ksDoneAt(key){try{var v=localStorage.getItem('ks_done_at_'+key);return v?parseInt(v)||0:0;}catch(e){return 0;}}
var _ksAudioManifest=null;var _ksAudioManifestLoading=null;var _ksCurrentAudio=null;var KS_VOICES=['injoon'];function ksGetVoice(){return'injoon';}
function ksSetVoice(v){try{localStorage.setItem('ks_voice','injoon');}catch(e){}}
window.ksGetVoice=ksGetVoice;window.ksSetVoice=ksSetVoice;try{var _vMigr=localStorage.getItem('ks_voice');if(_vMigr!=='injoon')localStorage.setItem('ks_voice','injoon');}catch(e){}
function ksGetRate(){try{return parseFloat(localStorage.getItem('ks_rate')||'1')||1;}catch(e){return 1;}}
function ksSetRate(r){try{localStorage.setItem('ks_rate',String(r));}catch(e){}
document.querySelectorAll('.ks-rate-toggle').forEach(function(b){b.classList.toggle('on',r!==1);});}
window.ksGetRate=ksGetRate;window.ksSetRate=ksSetRate;function _ksApplyRate(audio){var r=ksGetRate();if(r!==1){try{audio.playbackRate=r;audio.preservesPitch=true;audio.webkitPreservesPitch=true;}catch(e){}}}
var _ksDictLoaded=false,_ksDictLoading=null;
/* Le manifeste audio est scinde en deux. audio/manifest.json ne contient plus
   que les 2767 phrases des lecons/histoires/exercices (119 Ko) ; les 42711 mots
   du dictionnaire vivent dans audio/manifest-dict.json (1,3 Mo). Avant ce
   partage, 1,5 Mo etait telecharge sur CHAQUE page qui joue du son, alors
   qu'une lecon n'utilise qu'une poignee de cles.
   Le fichier dictionnaire n'est charge que si on en a vraiment besoin : soit la
   page l'annonce (window.KS_AUDIO_DICT = true, cas de dictionnaire.html), soit
   une lecture tombe sur une cle absente du coeur — on tente alors le
   dictionnaire une seule fois avant de conclure a l'absence d'audio. */
function _ksLoadDict(){if(_ksDictLoaded)return Promise.resolve(_ksAudioManifest);if(_ksDictLoading)return _ksDictLoading;_ksDictLoading=fetch('/audio/manifest-dict.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():{};}).then(function(d){_ksAudioManifest=_ksAudioManifest||{};for(var k in d){if(Object.prototype.hasOwnProperty.call(d,k)&&!_ksAudioManifest[k])_ksAudioManifest[k]=d[k];}_ksDictLoaded=true;return _ksAudioManifest;}).catch(function(){_ksDictLoaded=true;return _ksAudioManifest||{};});return _ksDictLoading;}
/* Les manifestes audio sont demandes en 'no-cache' : revalidation
   systematique, pas retelechargement. GitHub Pages les sert avec
   Cache-Control: max-age=600 et on ne peut pas changer cet en-tete ;
   avec 'default' le navigateur repondait depuis son cache sans rien
   demander, et un texte tout juste ajoute restait muet jusqu'a dix
   minutes. Pire : tant que la page restait ouverte, _ksAudioManifest
   gardait la version perimee en memoire. Avec l'ETag, une
   revalidation ne coute que quelques octets quand rien n'a change.
   Constate sur les 31 segments des podcasts, le 2026-10-29. */
function _ksLoadManifest(text){var core=_ksAudioManifest?Promise.resolve(_ksAudioManifest):(_ksAudioManifestLoading||(_ksAudioManifestLoading=fetch('/audio/manifest.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():{};}).then(function(m){_ksAudioManifest=m||{};return _ksAudioManifest;}).catch(function(){_ksAudioManifest={};return _ksAudioManifest;})));return core.then(function(m){if(_ksDictLoaded)return m;if(window.KS_AUDIO_DICT)return _ksLoadDict();if(text&&!m[text])return _ksLoadDict();return m;});}
/* Prechauffage du manifeste audio (119 Ko). Il partait a 21 ms, en pleine
   phase critique, sur TOUTES les pages -- y compris le tableau de bord, qui
   ne porte aucun declencheur audio dans son balisage. speak() sait charger le
   manifeste seul a la demande : ce prechargement n'est qu'une avance de
   confort. On la prend donc une fois la page chargee, quand la bande passante
   est libre, au lieu de la disputer aux polices et au CSS. Mesure : la page
   d'entree d'une session paie le cache froid, c'est la qu'un fetch de 119 Ko
   en concurrence coute le plus cher. */
if(typeof window!=='undefined'){var _ksWarmManifest=function(){try{_ksLoadManifest();}catch(e){}};var _ksIdle=window.requestIdleCallback||function(f){return setTimeout(f,200);};if(document.readyState==='complete'){_ksIdle(_ksWarmManifest);}else{window.addEventListener('load',function(){_ksIdle(_ksWarmManifest);});}}
var KS_TC_VOICES={narrateur:'F',mina:'F',emma:'F',jiwoo:'F',sujin:'F',maman:'F',halmeoni:'F',joon:'M',barista:'M',agent:'M',directeur:'M',recruteur:'M',harabeoji:'M'};var KS_SPEAKER_MAP={'emma':'emma','mina':'mina','ji-woo':'jiwoo','jiwoo':'jiwoo','joon':'joon','halmeoni':'halmeoni','grand-mère':'halmeoni','grand-mere':'halmeoni','agent immobilier':'agent','agent':'agent','directeur':'directeur','recruteur':'recruteur','maman':'maman','mère':'maman','mere':'maman','harabeoji':'harabeoji','sujin':'sujin','barista':'barista','min-ji':'sujin','minji':'sujin','민지':'sujin','infirmière':'sujin','infirmiere':'sujin','sarah':'sujin','médecin':'agent','medecin':'agent','tom':'agent','jihan':'agent','daru':'narrateur','guide':'narrateur','réceptionniste':'narrateur','receptionniste':'narrateur','voix':'narrateur'};var KS_DATASPEAKER_MAP={mom:'maman',bujang:'directeur',interviewer:'recruteur',emma:'emma',mina:'mina',joon:'joon',jiwoo:'jiwoo',sujin:'sujin',barista:'barista',halmeoni:'halmeoni',harabeoji:'harabeoji',agent:'agent'};function _ksNeuralFor(vkey){return(KS_TC_VOICES[vkey]==='M')?'injoon':'sunhi';}
function _ksDetectCharVoice(btn){if(!btn)return null;try{var dsEl=btn.closest('[data-speaker]');if(dsEl){var ds=(dsEl.getAttribute('data-speaker')||'').toLowerCase().trim();var dc=KS_DATASPEAKER_MAP[ds]||(KS_TC_VOICES[ds]?ds:null);if(dc)return dc;}
var bubble=btn.closest('.bubble');if(bubble){var nameEl=bubble.querySelector('.speaker-name');if(nameEl){var raw=(nameEl.textContent||'').toLowerCase().split('(')[0].trim().replace(/:$/,'').trim();if(KS_SPEAKER_MAP[raw])return KS_SPEAKER_MAP[raw];}}
var line=btn.closest('.line')||bubble;if(line){var ava=line.querySelector('[class*="ava-"]');if(ava){var key=null;(ava.className||'').split(/\s+/).forEach(function(c){if(c.indexOf('ava-')===0&&c!=='ava-init')key=c.slice(4);});if(key&&KS_TC_VOICES[key])return key;if(key&&KS_SPEAKER_MAP[key])return KS_SPEAKER_MAP[key];}}
return null;}catch(e){return null;}}
function speak(text,btn,opts){if(!text)return;opts=opts||{};var primary=_ksDetectCharVoice(btn)||'narrateur';_ksPlay(text,btn,[primary,_ksNeuralFor(primary)],opts);}
window.speak=speak;function speakAs(text,voiceOverride,btn,opts){opts=opts||{};if(!text)return;if(!voiceOverride)return speak(text,btn,opts);var chain=KS_TC_VOICES[voiceOverride]?[voiceOverride,_ksNeuralFor(voiceOverride)]:[voiceOverride];_ksPlay(text,btn,chain,opts);}
window.speakAs=speakAs;var _ksAudioEl=null;/* Un SEUL élément <audio> réutilisé pour toutes les lectures : Safari (Mac/iOS) ne déverrouille l'audio que par élément et par geste utilisateur — créer un nouvel objet Audio à chaque clic (dans le .then du manifest, hors du geste) faisait échouer les lectures suivantes (« ça marche une fois puis plus rien »). */function _ksSharedAudioEl(){if(!_ksAudioEl){_ksAudioEl=new Audio();}return _ksAudioEl;}function _ksPlay(text,btn,chain,opts){opts=opts||{};var onEnded=typeof opts.onended==='function'?opts.onended:null;var onError=typeof opts.onerror==='function'?opts.onerror:null;var onAudio=typeof opts.onaudio==='function'?opts.onaudio:null;if(_ksCurrentAudio){try{_ksCurrentAudio.pause();}catch(e){}_ksCurrentAudio=null;}
try{window.speechSynthesis.cancel();}catch(e){}
document.querySelectorAll('.speak-btn.playing, .bubble-audio.playing, .card-audio.playing, .recap-item.playing, .vplay.playing, .cr-play.playing').forEach(function(b){b.classList.remove('playing');});if(btn)btn.classList.add('playing');var cleaned=text.trim();if((cleaned.charAt(0)==='"'&&cleaned.charAt(cleaned.length-1)==='"')||(cleaned.charAt(0)==="'"&&cleaned.charAt(cleaned.length-1)==="'")){cleaned=cleaned.substring(1,cleaned.length-1).trim();}
_ksLoadManifest(cleaned).then(function(manifest){var hash=manifest[cleaned];if(!hash){if(btn)btn.classList.remove('playing');if(onError)onError();return;}
var i=0;(function tryNext(){if(i>=chain.length){if(btn)btn.classList.remove('playing');if(onError)onError();return;}
var src='audio/'+chain[i]+'/'+hash;i++;var audio=_ksSharedAudioEl();audio.src=src;_ksApplyRate(audio);_ksCurrentAudio=audio;if(onAudio)onAudio(audio);var done=false;audio.onended=function(){if(done)return;done=true;if(btn)btn.classList.remove('playing');if(_ksCurrentAudio===audio)_ksCurrentAudio=null;if(onEnded)onEnded();};audio.onerror=function(){if(done)return;done=true;if(_ksCurrentAudio===audio)_ksCurrentAudio=null;tryNext();};audio.play().catch(function(){if(done)return;done=true;if(_ksCurrentAudio===audio)_ksCurrentAudio=null;tryNext();});})();});}
function ksListenAll(container,opts){opts=opts||{};if(!container)return{stop:function(){}};var nodes=container.querySelectorAll('[data-speaker] .ko, .bubble .ko, .listen-line');if(!nodes.length){nodes=container.querySelectorAll('.ko');}
var items=[];nodes.forEach(function(el){var text=(el.textContent||'').trim();if(!text)return;var speakerEl=el.closest('[data-speaker]');var speaker=speakerEl?(speakerEl.getAttribute('data-speaker')||'').toLowerCase():'';var voice=(speaker==='mina'||speaker==='sunhi'||speaker==='female'||speaker==='f')?'sunhi':'injoon';items.push({text:text,voice:voice,el:el});});var stopped=false;var i=0;function next(){if(stopped)return;if(i>=items.length){if(opts.onEnd)opts.onEnd();return;}
var item=items[i];if(opts.onProgress)opts.onProgress(i,items.length,item.el);item.el.classList.add('listening');speakAs(item.text,item.voice,null,{onended:function(){item.el.classList.remove('listening');var last=item.text.charAt(item.text.length-1);var pause=(last==='?'||last==='!')?800:(last==='.'||last==='。')?600:400;i++;setTimeout(next,pause);},onerror:function(){item.el.classList.remove('listening');i++;setTimeout(next,300);}});}
next();return{stop:function(){stopped=true;try{window.speechSynthesis.cancel();}catch(e){}
if(_ksCurrentAudio){try{_ksCurrentAudio.pause();}catch(e){}_ksCurrentAudio=null;}
document.querySelectorAll('.listening').forEach(function(el){el.classList.remove('listening');});}};}
window.ksListenAll=ksListenAll;function ksNavigate(href){if(ksNavigate._going)return;ksNavigate._going=true;try{document.body.style.transition='opacity .22s ease';document.body.style.opacity='0';}catch(e){}
setTimeout(()=>{window.location.href=href;},200);}
window.ksNavigate=ksNavigate;window.addEventListener('pageshow',function(e){if(e.persisted||(document.body&&document.body.style.opacity==='0')){try{document.body.style.transition='';document.body.style.opacity='';}catch(err){}
ksNavigate._going=false;}});(function(){'use strict';var isLesson=/(^|\/)(lecon|exercice|quiz)[0-9a-z_]*\.html(\?|#|$)/i.test(location.pathname+location.search)||/(^|\/)(lecon|exercice|quiz)[0-9a-z_]*\.html$/i.test(location.pathname);var loadedAt=Date.now();function injectCSS(){if(document.getElementById('ks-quit-css'))return;var css=['#ks-quit{position:fixed;inset:0;z-index:99000;display:none;','align-items:center;justify-content:center;padding:24px;','background:rgba(8,14,24,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);','animation:ksqIn .2s ease both}','#ks-quit.on{display:flex}','@keyframes ksqIn{from{opacity:0}to{opacity:1}}','.ks-qm{width:100%;max-width:340px;background:#152030;','border:1.5px solid rgba(255,255,255,.1);border-radius:20px;','padding:28px 24px;text-align:center;','box-shadow:0 24px 64px rgba(0,0,0,.55);','animation:ksqUp .3s cubic-bezier(.34,1.4,.64,1) both}','@keyframes ksqUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}','.ks-qm-ic{width:52px;height:52px;border-radius:50%;margin:0 auto 14px;','background:rgba(248,113,113,.13);display:flex;align-items:center;justify-content:center}','.ks-qm-ic svg{width:26px;height:26px;stroke:#f87171;fill:none;stroke-width:2;','stroke-linecap:round;stroke-linejoin:round}','.ks-qm-t{font-family:"Playfair Display",serif;font-size:19px;font-weight:700;','color:#fff;margin-bottom:6px}','.ks-qm-x{font-size:13px;line-height:1.6;color:rgba(247,248,250,.55);margin-bottom:20px}','.ks-qm-btns{display:flex;flex-direction:column;gap:9px}','.ks-qm-b{width:100%;padding:13px;border-radius:12px;cursor:pointer;','font-family:"Inter",sans-serif;font-size:14px;font-weight:700;transition:all .18s;border:none}','.ks-qm-stay{background:#C9A96E;color:#0a1220}','.ks-qm-stay:hover{background:#D5BA8A}','.ks-qm-leave{background:transparent;border:1.5px solid rgba(255,255,255,.14);','color:rgba(247,248,250,.62)}','.ks-qm-leave:hover{border-color:rgba(248,113,113,.5);color:#f87171}',''].join('');var s=document.createElement('style');s.id='ks-quit-css';s.textContent=css;(document.head||document.documentElement).appendChild(s);}
function getModal(){var m=document.getElementById('ks-quit');if(m)return m;injectCSS();m=document.createElement('div');m.id='ks-quit';m.innerHTML='<div class="ks-qm" role="dialog" aria-modal="true" aria-label="Quitter la leçon">'+'<div class="ks-qm-ic"><svg viewBox="0 0 24 24">'+'<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>'+'<line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></div>'+'<div class="ks-qm-t">Quitter la leçon&thinsp;?</div>'+'<div class="ks-qm-x">Ta progression dans cette leçon ne sera pas sauvegardée. Tu devras la recommencer.</div>'+'<div class="ks-qm-btns">'+'<button class="ks-qm-b ks-qm-stay" type="button">Rester sur la leçon</button>'+'<button class="ks-qm-b ks-qm-leave" type="button">Quitter quand même</button>'+'</div>'+'</div>';document.body.appendChild(m);return m;}
var pendingAction=null;function closeModal(){var m=document.getElementById('ks-quit');if(m)m.classList.remove('on');document.body.style.overflow='';pendingAction=null;}
function openModal(action){pendingAction=action;var m=getModal();m.classList.add('on');document.body.style.overflow='hidden';m.querySelector('.ks-qm-stay').onclick=closeModal;m.querySelector('.ks-qm-leave').onclick=function(){var a=pendingAction;closeModal();if(a)a();};m.onclick=function(e){if(e.target===m)closeModal();};}
function lessonFinished(){if(document.querySelector('#ks-res.show'))return true;if(document.querySelector('.results.show, .results.on'))return true;var r=document.getElementById('results');if(r&&(r.style.display==='block'||r.style.display==='flex'))return true;return false;}
if(isLesson){document.addEventListener('click',function(e){var btn=e.target.closest&&e.target.closest('.quit,.bar-back,.back-btn,[data-quit]');if(!btn)return;if(Date.now()-loadedAt<4000)return;if(lessonFinished())return;e.preventDefault();e.stopImmediatePropagation();var href=btn.getAttribute('href');openModal(function(){if(href&&href!=='#')ksNavigate(href);else history.back();});},true);document.addEventListener('keydown',function(e){if(e.key==='Escape'&&document.getElementById('ks-quit')&&document.getElementById('ks-quit').classList.contains('on')){closeModal();}});}
document.addEventListener('click',function(e){if(e.defaultPrevented)return;if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;if(a.target&&a.target!==''&&a.target!=='_self')return;if(a.hasAttribute('download'))return;var href=a.getAttribute('href');if(!href||href[0]==='#')return;if(/^(https?:|mailto:|tel:|javascript:)/i.test(href))return;if(!/\.html(\?|#|$)/i.test(href))return;if(a.matches&&a.matches('.quit,.bar-back,.back-btn'))return;e.preventDefault();ksNavigate(href);},false);})();function _ksEnsureCurriculum(){if(typeof window.KSCurriculum!=='undefined')return Promise.resolve();if(window._ksCurriculumLoading)return window._ksCurriculumLoading;window._ksCurriculumLoading=new Promise(function(resolve){var s=document.createElement('script');s.src='/ks-curriculum.js';s.onload=function(){resolve();};s.onerror=function(){resolve();};document.head.appendChild(s);});return window._ksCurriculumLoading;}
var _KS_ENCOURAGE=[{kr:'잘했어요 !',fr:'Bien joué !'},{kr:'완벽해요 !',fr:'Parfait !'},{kr:'훌륭해요 !',fr:'Excellent !'},{kr:'대단해요 !',fr:'Tu es au top.'},{kr:'멋있어요 !',fr:'Magnifique session.'},{kr:'화이팅 !',fr:'Continue, tu progresses bien.'},{kr:'최고예요 !',fr:'Tu déchires.'},{kr:'계속 가요 !',fr:'Encore une et tu seras imbattable.'}];function _ksInjectFinishCSS(){if(document.getElementById('ks-finish-css'))return;var s=document.createElement('style');s.id='ks-finish-css';s.textContent=['#ks-finish{position:fixed;inset:0;z-index:99500;display:none;','flex-direction:column;align-items:center;justify-content:center;','padding:24px 20px;','background:linear-gradient(160deg,#0a1628 0%,#0F1B2D 50%,#1a2f4a 100%);','overflow-y:auto;animation:ksfIn .35s ease both}','#ks-finish.on{display:flex}','@keyframes ksfIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}','.ksf-inner{width:100%;max-width:380px;text-align:center}','.ksf-stars{display:flex;gap:6px;justify-content:center;margin-bottom:18px}','.ksf-star{width:32px;height:32px;opacity:.22;transform:scale(.7);','transition:all .45s cubic-bezier(.34,1.56,.64,1);display:inline-flex}','.ksf-star svg{width:32px;height:32px;fill:#C9A96E;stroke:#C9A96E;stroke-width:1}','.ksf-star.lit{opacity:1;transform:scale(1);filter:drop-shadow(0 2px 8px rgba(201,169,110,.55))}','.ksf-kr{font-family:"Playfair Display",Georgia,serif;font-size:34px;','font-weight:700;color:#C9A96E;margin:0 0 4px;line-height:1.1;letter-spacing:-.01em}','.ksf-title{font-family:"Inter",sans-serif;font-size:14px;letter-spacing:.18em;','text-transform:uppercase;color:rgba(247,248,250,.55);margin:0 0 22px;font-weight:600}','.ksf-stats{display:flex;gap:10px;width:100%;margin-bottom:22px}','.ksf-stat{flex:1;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);','border-radius:14px;padding:14px 8px}','.ksf-stat-n{font-family:"Playfair Display",serif;font-size:24px;color:#C9A96E;line-height:1}','.ksf-stat-l{font-size:10.5px;color:rgba(247,248,250,.55);text-transform:uppercase;','letter-spacing:.08em;font-weight:600;margin-top:4px}','.ksf-msg{font-size:14px;color:rgba(247,248,250,.7);line-height:1.65;','margin-bottom:24px;max-width:320px;margin-left:auto;margin-right:auto}','.ksf-msg em{color:#fff;font-style:normal;font-weight:600}','.ksf-next{width:100%;padding:15px 18px;border:none;border-radius:14px;','background:#C9A96E;color:#0a1220;font-family:"Inter",sans-serif;','font-size:15px;font-weight:800;cursor:pointer;transition:all .2s;','display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;','box-shadow:0 8px 24px rgba(201,169,110,.22)}','.ksf-next:hover{background:#D4B582;transform:translateY(-1px);','box-shadow:0 12px 32px rgba(201,169,110,.32)}','.ksf-next svg{width:16px;height:16px;stroke:currentColor;fill:none;','stroke-width:2.5;stroke-linecap:round}','.ksf-next-sub{font-size:11px;font-weight:600;opacity:.65;display:block;','margin-top:3px;letter-spacing:.04em}','.ksf-row{display:flex;gap:10px;width:100%;margin-top:10px}','.ksf-sec{flex:1;padding:12px;border-radius:14px;background:rgba(255,255,255,.05);','border:1.5px solid rgba(255,255,255,.1);color:rgba(247,248,250,.65);','font-family:"Inter",sans-serif;font-size:13px;font-weight:600;','cursor:pointer;text-decoration:none;text-align:center;transition:all .2s;','display:flex;align-items:center;justify-content:center;gap:6px}','.ksf-sec:hover{border-color:rgba(201,169,110,.4);color:#C9A96E}','.ksf-sec svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round}','.ksf-milestone{width:100%;background:linear-gradient(135deg,rgba(201,169,110,.18),rgba(201,169,110,.06));','border:1.5px solid rgba(201,169,110,.45);border-radius:14px;padding:14px 16px;margin-bottom:18px;','animation:ksfMilestone .6s cubic-bezier(.34,1.56,.64,1) both;text-align:left;position:relative;overflow:hidden}','@keyframes ksfMilestone{from{opacity:0;transform:scale(.92) translateY(8px)}to{opacity:1;transform:none}}','.ksf-milestone::before{content:"";position:absolute;top:-30px;right:-30px;width:90px;height:90px;','background:radial-gradient(circle,rgba(201,169,110,.35),transparent 70%);border-radius:50%}','.ksf-milestone-pct{font-family:"Playfair Display",serif;font-size:32px;font-weight:800;color:#C9A96E;line-height:1;display:inline-block;margin-right:10px}','.ksf-milestone-kr{font-family:"Playfair Display",serif;font-size:17px;color:#fff;font-weight:600;line-height:1.2;margin-bottom:4px}','.ksf-milestone-fr{font-size:13px;color:rgba(247,248,250,.7);line-height:1.4;margin-bottom:10px}','.ksf-milestone-cta{display:inline-flex;align-items:center;gap:6px;background:#C9A96E;color:#0a1220;','text-decoration:none;font-size:12px;font-weight:700;padding:7px 12px;border-radius:8px;letter-spacing:.02em}','.ksf-milestone-cta:hover{background:#D4B582}','.ksf-milestone-cta svg{width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2.5;stroke-linecap:round}','.ksf-confetti{position:fixed;inset:0;pointer-events:none;z-index:99600;overflow:hidden}','.ksf-conf-p{position:absolute;top:-20px;width:9px;height:14px;border-radius:2px;','animation:ksfConfFall var(--dur,2.8s) cubic-bezier(.32,.55,.62,1) var(--delay,0s) forwards;','opacity:0}','@keyframes ksfConfFall{','0%{opacity:0;transform:translate3d(0,-20px,0) rotate(0deg)}','8%{opacity:1}','90%{opacity:1}','100%{opacity:0;transform:translate3d(var(--dx,0px),100vh,0) rotate(var(--rot,720deg))}','}',''].join('');(document.head||document.documentElement).appendChild(s);}
function _ksCheckMilestone(){if(!window.KSCurriculum||typeof window.KSCurriculum.progress!=='function')return null;var p;try{p=window.KSCurriculum.progress();}catch(e){return null;}
if(!p||!p.total)return null;var pct=Math.round(p.done/p.total*100);var thresholds=[{pct:100,kr:'한국어 마스터!',fr:'Tu as fini le parcours.',sub:'C\'est le moment de réclamer ton diplôme.'},{pct:75,kr:'거의 다 왔어요',fr:'Trois quarts du parcours !',sub:'Tu vois la ligne d\'arrivée.'},{pct:50,kr:'반 왔어요!',fr:'Tu es à mi-chemin du parcours.',sub:'Le palier B1 est juste devant.'},{pct:25,kr:'잘 시작했어요!',fr:'Quart du parcours franchi.',sub:'Le rythme est lancé.'}];for(var i=0;i<thresholds.length;i++){var t=thresholds[i];if(pct>=t.pct){var flag='ks_milestone_'+t.pct;try{if(!localStorage.getItem(flag)){localStorage.setItem(flag,String(Date.now()));return t;}}catch(e){}
return null;}}
return null;}
function _ksRenderFinishOverlay(opts,next){_ksInjectFinishCSS();var existing=document.getElementById('ks-finish');if(existing)existing.remove();var stars=3;if(typeof opts.score==='number'&&typeof opts.total==='number'&&opts.total>0){var pct=opts.score/opts.total;stars=pct>=0.85?3:pct>=0.6?2:1;}
var milestone=_ksCheckMilestone();var seed=(opts.key||'x').split('').reduce(function(a,c){return a+c.charCodeAt(0);},0);var enc=_KS_ENCOURAGE[seed%_KS_ENCOURAGE.length];var nextHref=next&&next.href?next.href:'cours.html';var nextLabel=next&&next.title?next.title:'Mon parcours';var nextSubLbl=next&&next.lvlName?next.lvlName:'';var xp=(typeof ksGetXP==='function')?ksGetXP():0;var streak=(typeof ksGetStreak==='function')?ksGetStreak():0;var gainedXP=opts.xp||0;var starSvg='<svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';var arrowSvg='<svg viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>';var homeSvg='<svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>';var bookSvg='<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/></svg>';var milestoneHtml='';if(milestone){var mctaLabel=milestone.pct===100?'Voir mon diplôme':'Voir mon certificat';milestoneHtml='<div class="ksf-milestone">'+'<div style="position:relative;z-index:1">'+'<div><span class="ksf-milestone-pct">'+milestone.pct+'%</span>'+'<span lang="ko" class="ksf-milestone-kr">'+milestone.kr+'</span></div>'+'<div class="ksf-milestone-fr">'+milestone.fr+' '+milestone.sub+'</div>'+'<a class="ksf-milestone-cta" href="certificat.html">'+mctaLabel+arrowSvg+'</a>'+'</div>'+'</div>';}
var html='<div class="ksf-inner">'+'<div class="ksf-stars">'+'<span class="ksf-star'+(stars>=1?' lit':'')+'">'+starSvg+'</span>'+'<span class="ksf-star'+(stars>=2?' lit':'')+'">'+starSvg+'</span>'+'<span class="ksf-star'+(stars>=3?' lit':'')+'">'+starSvg+'</span>'+'</div>'+'<h2 lang="ko" class="ksf-kr">'+enc.kr+'</h2>'+'<div class="ksf-title">'+(opts.title||(typeof opts.score==='number'?'Score '+opts.score+' / '+opts.total:'Activité terminée'))+'</div>'+'<div class="ksf-stats">'+'<div class="ksf-stat"><div class="ksf-stat-n">+'+gainedXP+'</div><div class="ksf-stat-l">XP gagnés</div></div>'+'<div class="ksf-stat"><div class="ksf-stat-n">'+xp+'</div><div class="ksf-stat-l">XP total</div></div>'+
(streak>0?'<div class="ksf-stat"><div class="ksf-stat-n" style="color:#FF8050">'+streak+'</div><div class="ksf-stat-l">Jours</div></div>':'')+'</div>'+
milestoneHtml+'<p class="ksf-msg">'+enc.fr+(opts.mina?'<br/><em>'+opts.mina+'</em>':'')+'</p>'+'<a class="ksf-next" href="'+nextHref+'">'+'<span>Continuer'+(nextLabel&&nextLabel!=='Mon parcours'?', '+nextLabel:'')+(nextSubLbl?'<span class="ksf-next-sub">'+nextSubLbl+'</span>':'')+'</span>'+
arrowSvg+'</a>'+'<div class="ksf-row">'+'<a class="ksf-sec" href="cours.html">'+bookSvg+'Mon parcours</a>'+'<a class="ksf-sec" href="app.html">'+homeSvg+'Accueil</a>'+'</div>'+'</div>';var overlay=document.createElement('div');overlay.id='ks-finish';overlay.innerHTML=html;document.body.appendChild(overlay);overlay.offsetHeight;overlay.classList.add('on');if(milestone){var intensity=milestone.pct===100?90:50;_ksConfetti(intensity);}
_ksPrefetch([nextHref,'cours.html',milestone?'certificat.html':null]);}
function _ksPrefetch(urls){if(!Array.isArray(urls))urls=[urls];urls.forEach(function(url){if(!url||typeof url!=='string')return;if(url.indexOf('://')!==-1||url[0]==='#')return;if(document.querySelector('link[rel="prefetch"][href="'+url+'"]'))return;try{var link=document.createElement('link');link.rel='prefetch';link.href=url;link.as='document';document.head.appendChild(link);}catch(e){}});}
function _ksConfetti(count){count=count||60;var COLORS=['#C9A96E','#16A34A','#2563EB','#F59E0B','#7C3AED','#EC4899'];var prev=document.getElementById('ks-conf');if(prev)prev.remove();var wrap=document.createElement('div');wrap.id='ks-conf';wrap.className='ksf-confetti';wrap.setAttribute('aria-hidden','true');for(var i=0;i<count;i++){var p=document.createElement('span');p.className='ksf-conf-p';var dur=2.4+Math.random()*1.8;var delay=Math.random()*0.4;var startX=Math.random()*100;var dx=(Math.random()-0.5)*280;var rot=(Math.random()-0.5)*1440;var color=COLORS[Math.floor(Math.random()*COLORS.length)];var w=6+Math.floor(Math.random()*6);var h=10+Math.floor(Math.random()*8);p.style.cssText='left:'+startX+'%;'+'width:'+w+'px;height:'+h+'px;'+'background:'+color+';'+'--dur:'+dur+'s;'+'--delay:'+delay+'s;'+'--dx:'+dx+'px;'+'--rot:'+rot+'deg;';wrap.appendChild(p);}
document.body.appendChild(wrap);setTimeout(function(){if(wrap.parentNode)wrap.parentNode.removeChild(wrap);},5000);}
function ksGameReward(key,xp,score,opts){opts=opts||{};var gotXP=false;try{if(xp>0&&!localStorage.getItem(key+'_xp')){localStorage.setItem(key+'_xp','1');if(typeof ksAddXP==='function')ksAddXP(xp);gotXP=true;}}catch(e){}
var isNew=false,best=null;try{if(typeof score==='number'&&!isNaN(score)){var raw=localStorage.getItem('ks_best_'+key);var prev=raw===null?null:parseInt(raw);var better=prev===null||(opts.lowerIsBetter?score<prev:score>prev);if(better){localStorage.setItem('ks_best_'+key,String(score));isNew=prev!==null;best=score;}else{best=prev;}}}catch(e){}
var msgs=[];if(isNew)msgs.push('Nouveau record : '+score+(opts.label?' '+opts.label:''));if(gotXP)msgs.push('+'+xp+' XP');if(msgs.length){try{var t=document.createElement('div');t.setAttribute('role','status');t.style.cssText='position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(8px);z-index:9600;background:var(--navy,#0F1B2D);color:#fff;padding:10px 18px;border-radius:100px;font-size:13px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.25);opacity:0;transition:all .3s;white-space:nowrap;border:1.5px solid rgba(201,169,110,.4)';t.textContent=msgs.join(' · ');document.body.appendChild(t);requestAnimationFrame(function(){t.style.opacity='1';t.style.transform='translateX(-50%)';});setTimeout(function(){t.style.opacity='0';setTimeout(function(){t.remove();},350);},2600);}catch(e){}}
return{best:best,isNew:isNew,gotXP:gotXP};}
window.ksGameReward=ksGameReward;function ksTouchStreak(){try{var t=new Date().toISOString().slice(0,10);var l=localStorage.getItem('ks_lastplay');var s=parseInt(localStorage.getItem('ks_streak')||'0')||0;if(l===t)return s;var gap=l?(new Date(t)-new Date(l))/86400000:99;var nk;if(gap===1){nk=s+1;}else if(gap===2&&typeof ksUseFreeze==='function'&&ksUseFreeze()){nk=s+1;try{localStorage.setItem('ks_freeze_just_used','1');}catch(e){}}else{nk=1;}localStorage.setItem('ks_streak',String(nk));localStorage.setItem('ks_lastplay',t);var best=parseInt(localStorage.getItem('ks_beststreak')||'0')||0;if(nk>best)localStorage.setItem('ks_beststreak',String(nk));return nk;}catch(e){return 0;}}window.ksTouchStreak=ksTouchStreak;
function ksFinish(opts){opts=opts||{};if(opts.key){if(!window._ksFinished)window._ksFinished=Object.create(null);if(window._ksFinished[opts.key])return;window._ksFinished[opts.key]=true;}try{ksTouchStreak();}catch(e){}
var _doneBtn=document.getElementById('doneBtn');if(_doneBtn)_doneBtn.disabled=true;var _ksPremiereFois=opts.key?(typeof ksIsDone==='function'&&!ksIsDone(opts.key)):false;if(opts.key&&typeof ksMarkDone==='function')ksMarkDone(opts.key);/* Terminer une activite pour la premiere fois redonne une vie. On passe   par ksIsDone AVANT ksMarkDone : refaire la meme page ne rapporte plus   rien, donc personne ne peut farmer des vies en boucle. */if(_ksPremiereFois&&window.KSLives&&typeof KSLives.recompense==='function'){try{KSLives.recompense();}catch(e){}}if(opts.xp&&typeof ksAddXP==='function')ksAddXP(opts.xp);_ksEnsureCurriculum().then(function(){var nextAct=null;if(window.KSCurriculum&&typeof window.KSCurriculum.next==='function'){try{nextAct=window.KSCurriculum.next(location.pathname);}catch(e){}}
_ksRenderFinishOverlay(opts,nextAct);});}
window.ksFinish=ksFinish;window.ksConfetti=_ksConfetti;(function ksAutoFinishCTA(){function init(){if(document.getElementById('doneBtn')||document.getElementById('ksAutoFinish'))return;if(typeof _ksEnsureCurriculum!=='function')return;_ksEnsureCurriculum().then(function(){if(!window.KSCurriculum||!KSCurriculum.activities)return;var here=(location.pathname.split('/').pop()||'').toLowerCase();var act=KSCurriculum.activities.filter(function(a){return(a.href||'').toLowerCase()===here;})[0];if(!act||act.t!=='histoire')return;var done=KSCurriculum.isDone(act.key);var st=document.createElement('style');st.textContent='.ks-autofinish{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom));z-index:1100}'
+'.ks-autofinish-btn{display:inline-flex;align-items:center;gap:8px;background:linear-gradient(135deg,#e0c48a,var(--gold,#C9A96E));color:#3a2c12;font:800 14px/1 inherit;padding:13px 24px;border:none;border-radius:100px;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.28)}'
+'.ks-autofinish-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}';document.head.appendChild(st);var wrap=document.createElement('div');wrap.id='ksAutoFinish';wrap.className='ks-autofinish';wrap.innerHTML='<button type="button" class="ks-autofinish-btn">'
+(done?'Activité suivante':"J'ai terminé · Continuer")
+' <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></button>';document.body.appendChild(wrap);wrap.firstChild.addEventListener('click',function(){if(typeof ksFinish==='function')ksFinish({key:act.key,xp:done?0:12});});}).catch(function(){});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();})();(function ksStoryBackCTA(){function init(){if(!/\/histoire\d+\.html$/i.test(location.pathname))return;if(document.getElementById('ksStoryBack'))return;var st=document.createElement('style');st.textContent='.ks-storyback{display:flex;justify-content:center;padding:10px 16px calc(30px + env(safe-area-inset-bottom))}'
+'.ks-storyback a{display:inline-flex;align-items:center;gap:8px;background:var(--surf,#fff);border:1.5px solid var(--bd,#DAE3F2);color:var(--t2,#475E78);font:700 14px/1 inherit;padding:13px 24px;border-radius:100px;text-decoration:none}'
+'.ks-storyback a:hover{border-color:var(--gold-text,#71582B);color:var(--gold-text,#806238)}'
+'.ks-storyback svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}';document.head.appendChild(st);var wrap=document.createElement('div');wrap.id='ksStoryBack';wrap.className='ks-storyback';wrap.innerHTML='<a href="histoires.html"><svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg> Retour aux histoires</a>';var panel=document.querySelector('.story-panel');if(panel&&panel.parentNode)panel.parentNode.insertBefore(wrap,panel.nextSibling);else(document.querySelector('.main, main')||document.body).appendChild(wrap);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();})();document.addEventListener('DOMContentLoaded',()=>{(function(){if(document.querySelector('meta[name="view-transition"]'))return;var m=document.createElement('meta');m.name='view-transition';m.content='same-origin';document.head.appendChild(m);})();(function(){if(document.querySelector('.ks-skip-link'))return;var mainEl=document.querySelector('main, [role="main"], .main, #main')||document.querySelector('h1');if(!mainEl)return;if(!mainEl.id)mainEl.id='ks-main-content';if(!mainEl.hasAttribute('tabindex'))mainEl.setAttribute('tabindex','-1');var link=document.createElement('a');link.className='ks-skip-link';link.href='#'+mainEl.id;link.textContent='Aller au contenu';document.body.insertBefore(link,document.body.firstChild);})();(function(){var here=(location.pathname.split('/').pop()||'index.html').toLowerCase();document.querySelectorAll('nav.bar').forEach(function(n){if(!n.hasAttribute('aria-label'))n.setAttribute('aria-label','Barre supérieure');});document.querySelectorAll('nav.bnav').forEach(function(n){if(!n.hasAttribute('aria-label'))n.setAttribute('aria-label','Navigation principale');n.querySelectorAll('a[href]').forEach(function(a){var href=(a.getAttribute('href')||'').split('?')[0].split('#')[0].toLowerCase();if(!href)return;if(href===here||href.endsWith('/'+here)){a.setAttribute('aria-current','page');}});});document.querySelectorAll('nav.sidenav').forEach(function(n){if(!n.hasAttribute('aria-label'))n.setAttribute('aria-label','Menu latéral');});})();(function(){var here=(location.pathname.split('/').pop()||'index.html').toLowerCase();/* index.html a son propre pied de page complet (mentions, contact, reseaux,
   copyright) : le pied partage s'y ajoutait en doublon. Invisible tant qu'il
   ne portait que du texte legal, flagrant depuis que les reseaux y figurent. */
var SKIP=['index.html','gate.html','login.html','signup.html','onboarding.html','mentions-legales.html','a-propos.html','aide.html','404.html'];if(SKIP.indexOf(here)!==-1)return;if(document.querySelector('.ks-global-footer'))return;if(!document.getElementById('ks-footer-css')){var s=document.createElement('style');s.id='ks-footer-css';s.textContent='.ks-global-footer{text-align:center;padding:14px 16px 18px;font-size:11px;color:var(--gray);'+'background:transparent;line-height:1.6}'+'.ks-global-footer a{color:var(--gray);text-decoration:none;transition:color .15s;display:inline-flex;align-items:center;min-height:24px;padding:0 2px}'+'.ks-global-footer a:hover{color:var(--gold-text)}'+'.ks-global-footer .sep{margin:0 6px;opacity:.5}';document.head.appendChild(s);}
var footer=document.createElement('footer');footer.className='ks-global-footer';footer.setAttribute('role','contentinfo');footer.innerHTML='<a href="aide.html">Aide</a>'+'<span class="sep">·</span>'+'<a href="a-propos.html">À propos</a>'+'<span class="sep">·</span>'+'<a href="mentions-legales.html">Mentions légales</a>'+'<span class="sep">·</span>'+'<a href="mailto:contact@koreanstories.fr">Contact</a>'+'<span class="sep">·</span>'+/* Reseaux : liens texte, comme le reste de cette rangee. Pour en ajouter un
   (Discord), copier une ligne — il apparaitra sur les 484 pages d'un coup. */
'<a href="installer.html">Installer l\'app</a>'+'<span class="sep">·</span>'+'<a href="https://www.instagram.com/koreanstories.fr/" target="_blank" rel="noopener">Instagram</a>'+'<span class="sep">·</span>'+'<a href="https://www.tiktok.com/@koreanstories.fr" target="_blank" rel="noopener">TikTok</a>'+'<span class="sep">·</span>'+
/* Invitation Discord PERMANENTE (verifiee le 2026-08-12 via l'API publique
   Discord : expires_at = null). Elle ouvre sur #reglement.
   Si tu la remplaces un jour, verifie l'expiration AVANT de la coller :
     curl -s "https://discord.com/api/v10/invites/<code>?with_expiration=true"
   Une invitation par defaut expire au bout de 7 jours et meurt en silence
   sur les 484 pages a la fois. */
'<a href="https://discord.gg/jSQy3xW4CH" target="_blank" rel="noopener">Discord</a>'+'<span class="sep">·</span>'+'<span>© 2026 Korean Stories</span>';var bnav=document.querySelector('nav.bnav');if(bnav&&bnav.parentNode){bnav.parentNode.insertBefore(footer,bnav);}else{document.body.appendChild(footer);}})();const xp=ksGetXP();const streak=ksGetStreak();document.querySelectorAll('#xpVal, .xp-val, #xpEl, #xpSide').forEach(el=>{ksCountUp(el,xp);});document.querySelectorAll('#streakVal, .streak-val').forEach(el=>{ksCountUp(el,streak,{duration:500});if(streak>=7)el.classList.add('streak-hot');else el.classList.remove('streak-hot');});document.querySelectorAll('.js-dark-toggle, [data-action="dark-toggle"]').forEach(btn=>{btn.addEventListener('click',ksDarkToggle);const isDark=document.documentElement.getAttribute('data-theme')==='dark';btn.setAttribute('data-dark-icon',isDark?'dark':'light');});var _ksHere=(location.pathname.split('/').pop()||'index.html').toLowerCase();var KS_LIGHT_PAGES={'index.html':1,'':1,'a-propos.html':1,'mentions-legales.html':1,'aide.html':1,'404.html':1};var _ksIsLight=!!KS_LIGHT_PAGES[_ksHere];(function(){if(document.getElementById('ks-cookie-consent-script'))return;var s=document.createElement('script');s.id='ks-cookie-consent-script';s.src='/ks-cookie-consent.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-help-bot-script'))return;var s=document.createElement('script');s.id='ks-help-bot-script';s.src='/ks-help-bot.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-lesson-image-script'))return;if(document.readyState==='loading'){document.write('<script id="ks-lesson-image-script" src="/ks-lesson-image.js"><\/script>');return;}var s=document.createElement('script');s.id='ks-lesson-image-script';s.src='/ks-lesson-image.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-favorites-script'))return;var s=document.createElement('script');s.id='ks-favorites-script';s.src='/ks-favorites.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-nav-script'))return;var s=document.createElement('script');s.id='ks-nav-script';s.src='/ks-nav.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-pronounce-script'))return;var s=document.createElement('script');s.id='ks-pronounce-script';s.src='/ks-pronounce.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-search-script'))return;var s=document.createElement('script');s.id='ks-search-script';s.src='/ks-search.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-premium-script'))return;var s=document.createElement('script');s.id='ks-premium-script';s.src='/ks-premium.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-account-gate-script'))return;var s=document.createElement('script');s.id='ks-account-gate-script';s.src='/ks-account-gate.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-warmup-script'))return;var s=document.createElement('script');s.id='ks-warmup-script';s.src='/ks-warmup.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-install-prompt-script'))return;var s=document.createElement('script');s.id='ks-install-prompt-script';s.src='/ks-install-prompt.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-sw-update-script'))return;var s=document.createElement('script');s.id='ks-sw-update-script';s.src='/ks-sw-update.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight||_ksHere==='index.html'||_ksHere==='')(function(){if(document.getElementById('ks-onboarding-script'))return;var s=document.createElement('script');s.id='ks-onboarding-script';s.src='/ks-onboarding.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-notes-script'))return;var s=document.createElement('script');s.id='ks-notes-script';s.src='/ks-notes.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-weekly-script'))return;var s=document.createElement('script');s.id='ks-weekly-script';s.src='/ks-weekly.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-lives-script'))return;var s=document.createElement('script');s.id='ks-lives-script';s.src='/ks-lives.js';s.defer=true;document.head.appendChild(s);})();if(!_ksIsLight)(function(){if(document.getElementById('ks-album-watch-script'))return;var s=document.createElement('script');s.id='ks-album-watch-script';s.src='/ks-album-watch.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-whatsnew-script'))return;var s=document.createElement('script');s.id='ks-whatsnew-script';s.src='/ks-whatsnew.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-newsletter-popup-script'))return;var s=document.createElement('script');s.id='ks-newsletter-popup-script';s.src='/ks-newsletter-popup.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-tap-translate-script'))return;var s=document.createElement('script');s.id='ks-tap-translate-script';s.src='/ks-tap-translate.js';s.defer=true;document.head.appendChild(s);})();(function(){if(document.getElementById('ks-immersive-reader-script'))return;var s=document.createElement('script');s.id='ks-immersive-reader-script';s.src='/ks-immersive-reader.js';s.defer=true;document.head.appendChild(s);})();(function(){if(!document.querySelector('.bubble-audio, #listenBtn'))return;if(document.querySelector('.ks-rate-toggle'))return;var st=document.createElement('style');st.textContent='.ks-rate-toggle{position:fixed;left:14px;bottom:calc(76px + env(safe-area-inset-bottom));'+'z-index:80;display:flex;align-items:center;gap:6px;padding:8px 14px;border-radius:100px;'+'background:var(--surf,#fff);border:1.5px solid var(--bd,#DAE3F2);color:var(--t2,#475E78);'+'font-size:11px;font-weight:700;font-family:inherit;cursor:pointer;'+'box-shadow:0 4px 16px rgba(0,0,0,.12);transition:all .2s;opacity:.85;-webkit-tap-highlight-color:transparent}'+'.ks-rate-toggle:hover{opacity:1}'+'.ks-rate-toggle.on{background:var(--gold,#B8924E);border-color:var(--gold-text,#71582B);color:#fff;opacity:1}'+'.ks-rate-toggle .krt-ico{font-size:13px;line-height:1}';document.head.appendChild(st);var b=document.createElement('button');b.className='ks-rate-toggle';b.type='button';b.innerHTML='<span class="krt-ico"><svg class="ks-i" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:middle"><path d="M3 14a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6 1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14Z"/><path d="m17.5 11.5 2-.8"/><path d="M6.5 15.5 5 18"/><path d="M17.5 15.5 19 18"/></svg></span><span>Lent</span>';b.setAttribute('aria-pressed',ksGetRate()!==1?'true':'false');b.title='Lecture ralentie (×0.75) — idéal pour décortiquer la prononciation';if(ksGetRate()!==1)b.classList.add('on');b.addEventListener('click',function(){var slow=ksGetRate()===1;ksSetRate(slow?0.75:1);b.setAttribute('aria-pressed',slow?'true':'false');if(_ksCurrentAudio){try{_ksApplyRate(_ksCurrentAudio);if(!slow)_ksCurrentAudio.playbackRate=1;}catch(e){}}});document.body.appendChild(b);})();(function(){try{if(!document.querySelector('.ks-skip-link')){var main=document.querySelector('main')||document.querySelector('.main');if(main){if(!main.id)main.id='ks-main';if(main.tagName!=='MAIN'&&!main.getAttribute('role'))main.setAttribute('role','main');main.setAttribute('tabindex','-1');var skip=document.createElement('a');skip.className='ks-skip-link';skip.href='#'+main.id;skip.textContent='Aller au contenu';skip.addEventListener('click',function(e){e.preventDefault();main.focus({preventScroll:false});main.scrollIntoView();});document.body.insertBefore(skip,document.body.firstChild);}}}catch(e){}
var CLICKABLE='div[onclick], span[onclick], li[onclick], td[onclick]';function estUnFondDeModale(el){/* Un fond de modale occupe tout l'ecran et ne sert qu'a fermer : l'annoncer   comme un bouton donnerait « bouton » sur toute la page. On le laisse muet,   la fermeture au clavier passant par Echap. */if(/(^|[\s-])(overlay|backdrop|scrim)([\s-]|$)/i.test(el.className||''))return true;var s=getComputedStyle(el);return (s.position==='fixed'||s.position==='absolute') && parseInt(s.zIndex||0)>=100 && el.getBoundingClientRect().width>=innerWidth*0.9 && el.getBoundingClientRect().height>=innerHeight*0.9;}
function retrofit(root){try{(root.querySelectorAll?root.querySelectorAll(CLICKABLE):[]).forEach(function(el){if(el.closest('button, a, [role="button"], input, select, textarea')&&el.getAttribute('onclick')===null)return;if(estUnFondDeModale(el))return;if(!el.hasAttribute('role'))el.setAttribute('role','button');if(!el.hasAttribute('tabindex'))el.setAttribute('tabindex','0');});}catch(e){}}
retrofit(document);try{new MutationObserver(function(muts){muts.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType===1){if(n.matches&&n.matches(CLICKABLE))retrofit({querySelectorAll:function(){return[n];}});retrofit(n);}});});}).observe(document.body,{childList:true,subtree:true});}catch(e){}
document.addEventListener('keydown',function(e){if(e.key!=='Enter'&&e.key!==' ')return;var t=e.target;if(!t||t.tagName==='BUTTON'||t.tagName==='A'||t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable)return;if(t.hasAttribute('onclick')||(t.getAttribute('role')==='button'&&typeof t.onclick==='function')){e.preventDefault();t.click();}});(function(){var LIVE_SEL='#expl,#factTitle,[class*="feedback" i],[id*="feedback" i],[id^="fb"],.fb-strip,.quiz-fb,[class*="toast" i],[id*="toast" i]';function mark(el){if(el.nodeType===1&&!el.hasAttribute('aria-live'))el.setAttribute('aria-live','polite');}try{document.querySelectorAll(LIVE_SEL).forEach(mark);}catch(e){}try{new MutationObserver(function(muts){muts.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType!==1)return;if(n.matches&&n.matches(LIVE_SEL))mark(n);if(n.querySelectorAll)n.querySelectorAll(LIVE_SEL).forEach(mark);});});}).observe(document.body,{childList:true,subtree:true});}catch(e){}})();})();});(function(){try{var f=(location.pathname.split('/').pop()||'').toLowerCase();if(!/^histoire\d+\.html$/.test(f))return;if(document.querySelector('script[src="ks-stories.js"]'))return;var s=document.createElement('script');s.src='/ks-stories.js';s.defer=true;(document.head||document.documentElement).appendChild(s);}catch(e){}})();(function(){try{var f=(location.pathname.split('/').pop()||'').toLowerCase();if(!/^histoire\d+-bd\.html$/.test(f))return;if(document.querySelector('script[src="ks-bd.js"]'))return;var s=document.createElement('script');s.src='/ks-bd.js';s.defer=true;(document.head||document.documentElement).appendChild(s);}catch(e){}})();
/* ── Mesure d'audience — Cloudflare Web Analytics (2026-08-12) ──────────────
   Pose ici plutot que dans les 449 fichiers HTML : une seule ligne couvre
   tout le site, et il n'y a qu'un endroit a corriger le jour ou ca change.

   Depuis la refonte (2026-11-30), ce traceur n'est charge QU'AVEC l'accord du
   visiteur : l'exemption CNIL « mesure d'audience » exige des conditions
   (duree du traceur, conservation, information, opposition) qu'on ne peut pas
   demontrer pour cet outil. Dans le doute, on demande. Voir cookies.html.

   Le jeton n'est pas un secret : il est lu dans le code source de chaque
   page. Il identifie le site, il n'ouvre aucun acces au compte Cloudflare.

   Jamais sur localhost ni sur file:// — sinon les essais en developpement
   se melangent aux vrais visiteurs et faussent les chiffres. */
(function ksAudience(){
  /* Chargé UNIQUEMENT si le visiteur a accepté la mesure d'audience
     (bandeau, ks-cookie-consent.js). Sans accord : aucun script, aucune requête. */
  function charger(){
    try{
      var h = location.hostname;
      if (location.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h === '') return;
      if (document.querySelector('script[data-cf-beacon]')) return;   // deja pose
      var s = document.createElement('script');
      s.type = 'module';
      s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
      s.setAttribute('data-cf-beacon', '{"token": "752d04b9a1ed440da30c7c49ee1680ae"}');
      (document.body || document.head).appendChild(s);
    }catch(e){}
  }
  function verifier(){
    if (window.KSCookieConsent && KSCookieConsent.hasAudience && KSCookieConsent.hasAudience()) charger();
  }
  document.addEventListener('ks-cookie-consent-changed', verifier);
  /* le module de consentement est injecté après coup : on revérifie quelques fois */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(verifier, 0); });
  else setTimeout(verifier, 0);
  setTimeout(verifier, 800); setTimeout(verifier, 2500);
})();

/* ═══════════════════════════════════════════════════════════════════
   KSTimer — le chronomètre d'étude, continu d'une page à l'autre.
   ──────────────────────────────────────────────────────────────────
   Il vivait dans app.html sous forme de setInterval : ouvrir une leçon
   tuait la page, donc l'intervalle, donc le chrono. Une apprenante l'a
   signalé — le temps ne comptait JAMAIS pendant qu'elle étudiait, ce qui
   est exactement l'inverse de ce qu'on attend d'un timer d'étude.

   Deux corrections dans le même mouvement :

   1. L'état vit dans localStorage, pas dans la page. N'importe quelle
      page qui charge ks.js (451 sur 459) reprend le décompte là où la
      précédente l'a laissé.
   2. On compte des HORODATAGES, plus des battements. L'ancien tick()
      ajoutait 1 s par seconde écoulée — or les navigateurs brident les
      minuteries des onglets en arrière-plan (Chrome : une par minute),
      donc le total sous-comptait dès que l'onglet passait derrière.

   Deux garde-fous, parce qu'un chronomètre qui ment est pire qu'absent :
   - on ne compte que si la page est VISIBLE. Onglet caché, ordinateur
     en veille : le temps ne court pas ;
   - au-delà de TROU_MAX entre deux crédits, on considère que la personne
     est partie (navigateur fermé, machine endormie) : le trou n'est pas
     crédité et le chrono s'arrête de lui-même. Sans ça, un onglet oublié
     une nuit offrirait huit heures d'étude au réveil.

   Clés : ks_timer_on / ks_timer_base / ks_timer_vu, et les deux
   compteurs historiques ks_study_<jour> et ks_study_total, inchangés —
   le widget du tableau de bord et l'objectif quotidien continuent de
   les lire tels quels.
   ═══════════════════════════════════════════════════════════════════ */
(function (g) {
  'use strict';
  if (g.KSTimer) return;

  var TROU_MAX = 300;          // secondes
  var CADENCE  = 5000;         // millisecondes entre deux crédits

  function lire(k)      { try { return parseInt(localStorage.getItem(k) || '0', 10) || 0; } catch (e) { return 0; } }
  function ecrire(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function oter(k)      { try { localStorage.removeItem(k); } catch (e) {} }
  function deuxChiffres(n) { return (n < 10 ? '0' : '') + n; }
  function jour() {
    var d = new Date();
    return d.getFullYear() + '-' + deuxChiffres(d.getMonth() + 1) + '-' + deuxChiffres(d.getDate());
  }
  function actif()  { try { return localStorage.getItem('ks_timer_on') === '1'; } catch (e) { return false; } }
  function visible() { return typeof document === 'undefined' || document.visibilityState !== 'hidden'; }

  /* Verse le temps écoulé depuis le dernier passage dans les compteurs.
     Renvoie true si l'état a changé, pour que l'affichage se rafraîchisse. */
  function crediter() {
    if (!actif()) return false;
    var vu = lire('ks_timer_vu');
    var maintenant = Date.now();
    if (!vu) { ecrire('ks_timer_vu', maintenant); return false; }

    var delta = Math.floor((maintenant - vu) / 1000);
    if (delta <= 0) return false;

    if (delta > TROU_MAX) {
      /* Trou trop grand pour être une navigation : on ne crédite rien et
         on arrête, en gardant la session déjà comptée. */
      oter('ks_timer_on');
      ecrire('ks_timer_vu', maintenant);
      return true;
    }
    if (!visible()) { ecrire('ks_timer_vu', maintenant); return false; }

    ecrire('ks_timer_base', lire('ks_timer_base') + delta);
    ecrire('ks_study_' + jour(), lire('ks_study_' + jour()) + delta);
    ecrire('ks_study_total', lire('ks_study_total') + delta);
    ecrire('ks_timer_vu', maintenant);
    return true;
  }

  /* Secondes de la session en cours, crédit non encore versé compris. */
  function session() {
    var base = lire('ks_timer_base');
    if (!actif() || !visible()) return base;
    var vu = lire('ks_timer_vu');
    if (!vu) return base;
    var delta = Math.floor((Date.now() - vu) / 1000);
    return base + (delta > 0 && delta <= TROU_MAX ? delta : 0);
  }

  function demarrer()  { ecrire('ks_timer_vu', Date.now()); ecrire('ks_timer_on', '1'); }
  function pause()     { crediter(); oter('ks_timer_on'); }
  function remettre()  { crediter(); oter('ks_timer_on'); ecrire('ks_timer_base', 0); }

  crediter();
  setInterval(crediter, CADENCE);

  if (typeof document !== 'undefined') {
    /* pagehide plutôt que unload : c'est le seul que Safari iOS déclenche
       de façon fiable, et le seul compatible avec le cache de retour arrière. */
    g.addEventListener('pagehide', crediter);
    document.addEventListener('visibilitychange', function () {
      crediter();
      /* En revenant, on repart de maintenant : le temps passé ailleurs ne
         doit pas se retrouver crédité d'un bloc. */
      if (visible()) ecrire('ks_timer_vu', Date.now());
    });
  }

  g.KSTimer = {
    actif: actif, session: session, crediter: crediter,
    demarrer: demarrer, pause: pause, remettreAZero: remettre,
    aujourdhui: function () { return lire('ks_study_' + jour()); },
    total:      function () { return lire('ks_study_total'); }
  };
})(typeof window !== 'undefined' ? window : this);

/* Definie desormais dans ks-lecture-fr.js, qui est synchrone et arrive
   donc avant les scripts en ligne. Ce filet ne sert que si une page charge
   ks.js sans ks-lecture-fr.js -- aucune aujourd'hui, mais la fonction ne
   doit jamais redevenir indisponible. */
if (typeof window !== 'undefined' && typeof window.ksLireDe !== 'function') {
  window.ksLireDe = function (o) {
    if (!o) return '';
    var kr = o.kr || o.kor || o.ko || o.hangeul || '';
    try { if (kr && window.KSLectureFR) return window.KSLectureFR.lire(kr); } catch (e) {}
    return o.rom || '';
  };
}

/* ── lang="ko" sur le coréen produit par les scripts ──────────────────────
   WCAG 3.1.2 : sans cette indication, une synthèse vocale lit le coréen avec
   la voix de la page, donc en français. Le balisage statique est posé dans
   les fichiers ; ici on traite ce que les scripts créent après coup (options
   de quiz, tableaux, listes de révision), où la classe ne dit pas la langue :
   la décision se prend sur le CONTENU, pas sur le nom de classe. */
(function () {
  var KR = /[가-힣]/;
  var LATIN = /[A-Za-zÀ-ÿ]/g;
  var OPAQUE = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, TEMPLATE: 1 };

  /* Vrai seulement si un ancetre declare DEJA le coreen. Tester la simple
     presence d'un attribut lang ne marche pas : <html lang="fr"> est l'ancetre
     de tout, et plus rien ne serait marque. */
  function dansDuCoreen(el) {
    for (var p = el; p && p !== document.documentElement; p = p.parentElement) {
      var l = p.getAttribute && p.getAttribute('lang');
      if (l) return l.toLowerCase().indexOf('ko') === 0;
    }
    return false;
  }

  function essentiellementCoreen(t) {
    if (!KR.test(t)) return false;
    var kr = (t.match(/[가-힣]/g) || []).length;
    var la = (t.match(LATIN) || []).length;
    return la <= Math.max(2, kr / 3);
  }

  function marquer(racine) {
    if (!racine || !racine.querySelectorAll) return;
    var n = 0;
    var els = racine.querySelectorAll('span,div,td,th,p,b,strong,em,i,li,button,a,dt,dd,h1,h2,h3,h4,h5,h6');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (OPAQUE[el.tagName]) continue;
      if (el.getAttribute('lang')) continue;
      var t = (el.textContent || '').trim();
      if (!t || t.length > 300) continue;
      if (!essentiellementCoreen(t)) continue;
      if (dansDuCoreen(el.parentElement)) continue;
      el.setAttribute('lang', 'ko');
      n++;
    }
    return n;
  }

  var enAttente = null;
  function planifier() {
    if (enAttente) return;
    enAttente = setTimeout(function () { enAttente = null; marquer(document.body); }, 120);
  }

  function demarrer() {
    marquer(document.body);
    try {
      new MutationObserver(planifier).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
  window.ksMarquerCoreen = marquer;
})();

/* ── Activation au clavier des éléments cliquables ────────────────────────
   WCAG 2.1.1 : un <div onclick> n'est ni atteignable au clavier ni activable
   à l'Entrée, contrairement à <button>. Le site en comptait 401 : phrases à
   écouter, cartes à déplier, options de quiz. Ils portent désormais
   role="button" et tabindex="0" ; ce gestionnaire-ci leur rend l'activation
   à l'Entrée et à la barre d'espace, comme un vrai bouton. */
(function () {
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var el = e.target;
    if (!el || !el.getAttribute) return;
    if (el.getAttribute('role') !== 'button') return;
    var t = el.tagName;
    /* les éléments nativement activables se débrouillent seuls */
    if (t === 'BUTTON' || t === 'A' || t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
    if (el.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();          /* la barre d'espace ne doit pas faire défiler */
    el.click();
  });
})();

/* ── Page courante signalée dans la navigation (aria-current) ────────────────
   Le site a deux navigations : la barre latérale codée en dur dans les pages
   et le menu de ks-menu.js. Marquer la page courante aide à se repérer, et un
   lecteur d'écran l'annonce (« page actuelle »). On compare le nom de fichier
   seul, les liens étant parfois relatifs, parfois avec une ancre. */
(function marquerPageCourante(){
  function nom(href){
    if(!href) return '';
    try{
      var u = new URL(href, location.href);
      if(u.origin !== location.origin) return '';
      var p = u.pathname.replace(/\/+$/,'');
      p = p.slice(p.lastIndexOf('/')+1);
      return p || 'index.html';
    }catch(e){ return ''; }
  }
  function passe(){
    var ici = nom(location.href);
    if(!ici) return;
    document.querySelectorAll('nav a[href], .ksm-body a[href], .ksm-sec a[href], .ksm-panel a[href], .side-nav a[href], .side-block a[href], .bnav a[href]')
      .forEach(function(a){
        if(nom(a.getAttribute('href')) === ici) a.setAttribute('aria-current','page');
        else if(a.getAttribute('aria-current') === 'page') a.removeAttribute('aria-current');
      });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', passe);
  else passe();
  /* le menu est construit après coup : on repasse une fois qu'il existe */
  setTimeout(passe, 600);
})();


/* ═════════════════════════════════════════════════════════════════
   KSMinor : accord parental des moins de 15 ans.
   Statuts : 'no' (15 ans ou plus, ou non renseigné) · 'pending' ·
             'granted' · 'refused'.
   Tant que l'accord n'est pas 'granted', les fonctions fondées sur le
   consentement et visibles par d'autres (classement, avis, newsletter)
   restent coupées. Le statut est relu depuis le Worker, qui seul enregistre
   la réponse du parent. Limite assumée : cette règle protège l'enfant qui joue
   le jeu ; elle n'est pas un verrou contre quelqu'un qui contournerait volontairement
   les limites de son propre navigateur (la loi demande des « efforts raisonnables »).
   ═════════════════════════════════════════════════════════════════ */
(function(){
  var BASE = 'https://ks-premium.delicate-voice-1d19.workers.dev';
  function get(){ try{ return localStorage.getItem('ks_minor') || 'no'; }catch(e){ return 'no'; } }
  function set(v){ try{ localStorage.setItem('ks_minor', v); }catch(e){} }
  var api = {
    status: get,
    publicBlocked: function(){ var s = get(); return s === 'pending' || s === 'refused'; },
    message: function(){
      var s = get();
      if (s === 'refused') return 'Ton parent a refusé cette fonction. Elle reste désactivée.';
      return 'Cette fonction sera disponible quand un parent ou responsable légal aura donné son accord (un e-mail lui a été envoyé).';
    },
    refresh: function(){
      if (get() !== 'pending') return;
      try{
        var last = parseInt(sessionStorage.getItem('ks_minor_chk') || '0', 10);
        if (Date.now() - last < 600000) return;           /* au plus une fois / 10 min */
        sessionStorage.setItem('ks_minor_chk', String(Date.now()));
        var u = JSON.parse(localStorage.getItem('ks_user') || 'null');
        if (!u || !u.uid) return;
        fetch(BASE + '/parental/status?uid=' + encodeURIComponent(u.uid))
          .then(function(r){ return r.ok ? r.json() : null; })
          .then(function(d){
            if (!d || !d.status || d.status === get() || d.status === 'none') return;
            if (d.status === 'granted' || d.status === 'refused'){
              set(d.status);
              try{ document.dispatchEvent(new CustomEvent('ks-minor-changed', { detail: d.status })); }catch(e){}
            }
          }).catch(function(){});
      }catch(e){}
    }
  };
  window.KSMinor = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', api.refresh);
  else api.refresh();
})();
