// Paint check: with a transparent page background, nothing may be drawn outside the island (glass box + ears): no halo, no shadow, no dark rectangle.
// Run: NODE_PATH=$(npm root -g) node tests/paint.test.js
const path=require('path'),{chromium}=require('playwright'),{makeMock}=require('./ui.cases');
const url='file://'+path.join(__dirname,'..','renderer','index.html');
let bad=0;
(async()=>{const b=await chromium.launch();
for(const [look,layout,state] of [['black','compact','collapsed'],['glass','compact','collapsed'],['black','compact','open'],['glass','compact','open'],['glass','elongated','open'],['black','compact','hidden']]){
 const dims=layout==='elongated'?[1040,254]:[660,330];
 const p=await b.newPage({viewport:{width:dims[0]+48,height:dims[1]+24}});
 await p.addInitScript(`(${makeMock})(window)`);await p.goto(url);
 await p.evaluate(({dims,look,layout,state})=>{const i=document.getElementById('island');i.style.setProperty('--ew',dims[0]+'px');i.style.setProperty('--eh',dims[1]+'px');
  window.__cbs.Settings({settings:{size:'medium',openMode:'click',hoverDelay:.2,autoHide:state==='hidden',buddy:state!=='hidden',showStats:false,openAtLogin:true,keepAwake:false,display:'primary',shortcuts:[],look,layout,lyrics:true,musicMode:'all',musicApps:[],nav:['tray','clips'],dropFolder:''},dims,displays:[],lead:true});
  if(state==='open')window.__island.expand('home');
  window.__cbs.Media({active:true,current:'Spotify.exe',sessions:[{id:'Spotify.exe',title:'Blinding Lights',artist:'The Weeknd',playing:true,pos:30,end:200}]});},{dims,look,layout,state});
 await p.waitForTimeout(1500);
 const r=await p.evaluate(()=>{const g=document.querySelector('.glass').getBoundingClientRect();const i=document.getElementById('island').getBoundingClientRect();return {g:[g.left,g.top,g.right,g.bottom],i:[i.left,i.top,i.right,i.bottom],vw:innerWidth,vh:innerHeight}});
 const png=await p.screenshot({omitBackground:true});
 const data=await p.evaluate(async b64=>{const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return Array.from(x.getImageData(0,0,c.width,c.height).data)},png.toString('base64')).catch(()=>null);
 // count painted pixels outside island's box (island element incl. ears)
 let out=0,max=0;const W=r.vw,H=r.vh;if(data){for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=data[(y*W+x)*4+3];if(a>0){const inI=x>=r.i[0]-1&&x<=r.i[2]+1&&y>=r.i[1]-1&&y<=r.i[3]+1;if(!inI){out++;max=Math.max(max,a)}}}}
 if(out)bad++; console.log(look,layout,state,out?'FAIL':'ok','- painted px outside the island:',out);
 await p.close();}
await b.close(); if(bad){console.error('paint test FAILED');process.exit(1);} console.log('paint tests passed');})();
