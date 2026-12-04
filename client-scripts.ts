// Scripts injected into proxied pages. All of the site's own scripts are removed first.
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export function bridgeScript(url: string, tier: string): string {
  return `(function(){
var URL_=${json(url)},TIER=${json(tier)};
function send(m){
  if(window.parent!==window){window.parent.postMessage(m,location.origin)}
  else if(m.type==='kb:navigate'){location.href='/api/proxy?url='+encodeURIComponent(m.url)}
}
send({type:'kb:loaded',url:URL_,title:document.title,tier:TIER});
document.addEventListener('click',function(e){
  var bank=window.parent!==window&&e.target.closest&&e.target.closest('[data-kb-bank]');
  if(bank){e.preventDefault();send({type:'kb:navigate',url:bank.getAttribute('data-kb-bank')});return}
  var a=e.target.closest&&e.target.closest('[data-kb]');
  if(a){e.preventDefault();send({type:'kb:navigate',url:a.getAttribute('data-kb')})}
},true);
document.addEventListener('submit',function(e){
  e.preventDefault();
  var f=e.target,action=f.getAttribute('data-kb-action');
  if(!action)return;
  var u=new URL(action);u.search=new URLSearchParams(new FormData(f)).toString();
  send({type:'kb:navigate',url:u.href});
},true);
})();`;
}

const FACE_API = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15';

/**
 * Images start blurred and stay blurred unless every check passes.
 * Skin share is measured over the non-white pixels, so a white studio background
 * cannot dilute it. Colourless images stay blurred (skin cannot be judged).
 */
export function detectorScript(nonce: string): string {
  return `(function(){
var BASE=${json(FACE_API)};
var s=document.createElement('script');s.src=BASE+'/dist/face-api.js';s.nonce=${json(nonce)};
s.onload=async function(){
  try{
    await faceapi.nets.tinyFaceDetector.loadFromUri(BASE+'/model/');
    var imgs=document.querySelectorAll('img[data-kb-img]');
    for(var i=0;i<imgs.length;i++){await check(imgs[i])}
  }catch(e){}
};
document.head.appendChild(s);
async function check(img){
  try{
    img.loading='eager';
    await img.decode();
    var w=img.naturalWidth,h=img.naturalHeight;
    if(w<40||h<40)return;
    var k=Math.min(1,416/Math.max(w,h)),c=document.createElement('canvas');
    c.width=Math.round(w*k);c.height=Math.round(h*k);
    var x=c.getContext('2d',{willReadFrequently:true});
    x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
    x.drawImage(img,0,0,c.width,c.height);
    var d=x.getImageData(0,0,c.width,c.height).data,fg=0,skin=0,color=0;
    for(var p=0;p<d.length;p+=4){
      var r=d[p],g=d[p+1],b=d[p+2];
      if(r>238&&g>238&&b>238)continue;
      fg++;
      if(Math.max(r,g,b)-Math.min(r,g,b)>18)color++;
      var cb=128-0.1687*r-0.3313*g+0.5*b,cr=128+0.5*r-0.4187*g-0.0813*b;
      if(cb>=77&&cb<=127&&cr>=133&&cr<=173&&r>40)skin++;
    }
    if(!fg||color/fg<0.04||skin/fg>0.12)return;
    var faces=await faceapi.detectAllFaces(c,new faceapi.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:0.25}));
    if(faces.length===0)img.style.setProperty('filter','none','important');
  }catch(e){}
}
})();`;
}
