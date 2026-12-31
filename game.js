const $=s=>document.querySelector(s);
const video=$('#video'), captureCanvas=$('#captureCanvas'), gameCanvas=$('#gameCanvas'), ctx=gameCanvas.getContext('2d');
let stream=null, portrait=null, audioOn=true, audioCtx=null;
const COLS=21,ROWS=19,TILE=34, W=COLS*TILE,H=ROWS*TILE;
gameCanvas.width=W; gameCanvas.height=H;
// # wall, . pea, o super pea, spaces are safe corridors
const MAP=[
"#####################",
"#o........#........o#",
"#.###.###.#.###.###.#",
"#.....#.......#.....#",
"###.#.#.#####.#.#.###",
"#...#.....#.....#...#",
"#.#####.#.#.#.#####.#",
"#.......#...#.......#",
"#.###.###   ###.###.#",
"#.....#       #.....#",
"#.###.# ## ## #.###.#",
"#...#.#       #.#...#",
"###.#.### # ###.#.###",
"#.....#...#...#.....#",
"#.#####.#####.#####.#",
"#o..#...........#..o#",
"###.#.#.#####.#.#.###",
"#.....#.......#.....#",
"#####################"];
let grid,player,spirits,score,lives,state,last,touchStart,powerUntil;
const POWER_TIME=7000;
const dirs={left:{x:-1,y:0,a:Math.PI},right:{x:1,y:0,a:0},up:{x:0,y:-1,a:-Math.PI/2},down:{x:0,y:1,a:Math.PI/2}};

function beep(freq=400,d=.06,type='square'){if(!audioOn)return;audioCtx??=new (window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(.035,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+d);o.connect(g).connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+d)}
let cameraRequest=0, mouthY=5, flipped=false;
const preview=$('#profilePreview');
function showReview(active){
  preview.hidden=$('#review').hidden=!active;
  $('#cameraBtn').textContent=active?'PLAY WITH THIS FACE':'TURN ON CAMERA';
}
function updatePreview(){
  const c=preview.getContext('2d');
  c.clearRect(0,0,400,400);
  c.save();
  c.translate(200,190);
  c.scale(10,10);
  drawProfile(c,.38);
  c.restore();
}
$('#mouthHeight').oninput=e=>{mouthY=Number(e.target.value);updatePreview()};
$('#flip').onclick=()=>{flipped=!flipped;updatePreview()};
$('#retake').onclick=()=>{showReview(false);portrait=null;enableCamera()};
function stopCamera(){
  cameraRequest++;
  stream?.getTracks().forEach(track=>track.stop());
  stream=null;
  video.srcObject=null;
  $('#cameraFallback').hidden=false;
  $('#cameraBtn').disabled=false;
  $('#cameraBtn').textContent='TURN ON CAMERA';
  $('#cameraStatus').textContent='';
}
async function enableCamera(){
  if(!preview.hidden){startGame();return}
  if(stream){snap();return}
  const request=++cameraRequest;
  $('#cameraBtn').disabled=true;
  try{
    const input=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
    if(request!==cameraRequest){
      input.getTracks().forEach(track=>track.stop());
      return;
    }
    stream=input;
    video.srcObject=input;
    await video.play();
    if(request!==cameraRequest)return;
    $('#cameraFallback').hidden=true;
    $('#cameraBtn').disabled=false;
    $('#cameraBtn').textContent='SNAP MY CHOMPER';
    $('#cameraStatus').textContent='Face right in the circle. Line up your lips with the green mark.';
  }catch(e){
    if(request!==cameraRequest)return;
    stopCamera();
    $('#cameraStatus').textContent='Camera unavailable. You can still play with the house chomper.';
  }
}
function snap(){
  // Match the 80% guide in the square, mirrored preview.
  const size=.8*Math.min(video.videoWidth,video.videoHeight);
  if(!size || video.readyState<2){
    $('#cameraStatus').textContent='Waiting for camera video. Try snapping again.';
    return;
  }
  captureCanvas.width=captureCanvas.height=320;
  const context=captureCanvas.getContext('2d');
  context.translate(320,0);
  context.scale(-1,1);
  context.drawImage(video,(video.videoWidth-size)/2,(video.videoHeight-size)/2,size,size,0,0,320,320);
  stopCamera();
  portrait=captureCanvas;
  flipped=false;
  mouthY=5;
  $('#mouthHeight').value=mouthY;
  showReview(true);
  updatePreview();
  $('#cameraStatus').textContent='Face right and adjust the slider until the bite meets your lips.';
}
function startGame(){
  showReview(false);
  stopCamera();
  $('#intro').hidden=true;$('#gamePanel').hidden=false;window.scrollTo({top:0,behavior:'smooth'});
  grid=MAP.map(r=>r.split(''));score=0;lives=3;state='playing';last=performance.now();powerUntil=0;
  player={x:10,y:15,px:10*TILE+TILE/2,py:15*TILE+TILE/2,dir:dirs.left,next:dirs.left,death:0};
  const colors=['#ff6d9e','#58dde2','#f6a63b'];spirits=[[9,9],[10,9],[11,9]].map((p,i)=>({x:p[0],y:p[1],px:p[0]*TILE+17,py:p[1]*TILE+17,dir:i===0?dirs.left:dirs.right,color:colors[i],mood:i}));
  $('#gameOverlay').hidden=true;updateHud();requestAnimationFrame(loop)
}
function open(x,y){return y>=0&&y<ROWS&&x>=0&&x<COLS&&grid[y][x]!=='#'}
function centered(o){return Math.abs(o.px-(o.x*TILE+17))<2&&Math.abs(o.py-(o.y*TILE+17))<2}
function moveEntity(o,speed,isPlayer=false){
  if(centered(o)){o.px=o.x*TILE+17;o.py=o.y*TILE+17;if(isPlayer&&open(o.x+o.next.x,o.y+o.next.y))o.dir=o.next;if(!open(o.x+o.dir.x,o.y+o.dir.y))return;o.x+=o.dir.x;o.y+=o.dir.y}
  o.px+=o.dir.x*speed;o.py+=o.dir.y*speed;
}
function spiritThink(s){
  if(!centered(s))return;const opts=Object.values(dirs).filter(d=>open(s.x+d.x,s.y+d.y)&&!(d.x===-s.dir.x&&d.y===-s.dir.y));if(!opts.length){s.dir={x:-s.dir.x,y:-s.dir.y,a:0};return}
  const fleeing=performance.now()<powerUntil&&!s.eaten;
  opts.sort((a,b)=>{const da=Math.hypot(player.x-(s.x+a.x),player.y-(s.y+a.y));const db=Math.hypot(player.x-(s.x+b.x),player.y-(s.y+b.y));return (fleeing?db-da:da-db)+(Math.random()-.5)*.1});s.dir=opts[0]
}
function eatSpirit(s){score+=200;s.eaten=true;s.x=10;s.y=9;s.px=s.x*TILE+17;s.py=s.y*TILE+17;s.dir=dirs.up;beep(880,.12,'sine');updateHud()}
function update(dt){if(state!=='playing')return;const now=performance.now();if(now>=powerUntil)spirits.forEach(s=>s.eaten=false);moveEntity(player,Math.min(3.1,dt*.19),true);if(centered(player)){const cell=grid[player.y][player.x];if(cell==='.'||cell==='o'){grid[player.y][player.x]=' ';score+=cell==='o'?50:10;if(cell==='o'){powerUntil=now+POWER_TIME;spirits.forEach(s=>s.eaten=false)}beep(cell==='o'?650:470);updateHud();if(!grid.some(r=>r.includes('.')||r.includes('o')))return finish(true)}}spirits.forEach(s=>{spiritThink(s);moveEntity(s,Math.min(2.15,dt*(now<powerUntil ? .1 : .13)));if(Math.hypot(s.px-player.px,s.py-player.py)<22){if(now<powerUntil){if(!s.eaten)eatSpirit(s)}else die()}})}
function die(){if(state!=='playing')return;state='dying';powerUntil=0;player.death=performance.now();beep(110,.5,'sawtooth');setTimeout(()=>{lives--;updateHud();if(lives<=0)finish(false);else{player.x=10;player.y=15;player.px=357;player.py=527;player.dir=dirs.left;player.next=dirs.left;spirits.forEach((s,i)=>{s.x=9+i;s.y=9;s.px=s.x*TILE+17;s.py=323;s.eaten=false});state='playing'}},1100)}
function finish(win){state='done';$('#overlayKicker').textContent=win?'HARVEST COMPLETE':'THE SPIRITS GOT YOU';$('#overlayTitle').textContent=win?'PEA-RFECT!':'OH, SNAP!';$('#overlayScore').textContent=`FINAL SCORE  ${String(score).padStart(4,'0')}`;$('#gameOverlay').hidden=false}
function updateHud(){$('#score').textContent=String(score).padStart(4,'0');$('#lives').textContent='●'.repeat(lives)}
function draw(){ctx.fillStyle='#100d2c';ctx.fillRect(0,0,W,H);for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){const c=grid[y][x],px=x*TILE,py=y*TILE;if(c==='#'){ctx.fillStyle=(x+y)%3===0?'#7657ef':'#6243d3';roundRect(px+3,py+3,TILE-6,TILE-6,7);ctx.fill();ctx.strokeStyle='#a99afa';ctx.lineWidth=1;ctx.stroke()}else if(c==='.'||c==='o'){ctx.fillStyle='#bce93f';ctx.beginPath();ctx.arc(px+17,py+17,c==='o'?7:3.5,0,Math.PI*2);ctx.fill();if(c==='o'){ctx.strokeStyle='#fff7dc';ctx.stroke();ctx.fillStyle='#65b947';ctx.fillRect(px+17,py+7,2,4)}}}spirits.forEach(drawSpirit);drawPlayer();if(state==='paused'){ctx.fillStyle='#100d2ccc';ctx.fillRect(0,0,W,H);ctx.fillStyle='#fff7dc';ctx.textAlign='center';ctx.font='48px Shrikhand';ctx.fillText('SNACK BREAK',W/2,H/2)}}
function roundRect(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r)}
let pausedAt;
function drawSpirit(s){ctx.save();ctx.translate(s.px,s.py);const now=state==='paused'?pausedAt:performance.now(),frightened=now<powerUntil&&!s.eaten,flashing=powerUntil-now<1800&&Math.floor(now/180)%2===0;const bob=Math.sin(now/160+s.mood)*2;ctx.translate(0,bob);ctx.fillStyle=frightened?(flashing?'#fff7dc':'#3158c9'):s.color;ctx.beginPath();ctx.arc(0,-4,14,Math.PI,0);ctx.lineTo(14,12);ctx.lineTo(7,8);ctx.lineTo(0,13);ctx.lineTo(-7,8);ctx.lineTo(-14,12);ctx.closePath();ctx.fill();ctx.strokeStyle='#100d2c';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='white';ctx.beginPath();ctx.arc(-5,-5,4,0,7);ctx.arc(5,-5,4,0,7);ctx.fill();ctx.fillStyle='#100d2c';ctx.beginPath();ctx.arc(-4+s.dir.x*2,-4+s.dir.y*2,1.7,0,7);ctx.arc(6+s.dir.x*2,-4+s.dir.y*2,1.7,0,7);ctx.fill();ctx.restore()}
function drawProfile(c,angle){
  // Split the circle at the lips. Only the lower segment pivots.
  const edge=Math.asin(mouthY/16);
  for(const jaw of [true,false]){
    c.save();
    if(jaw){
      c.translate(0,mouthY);
      c.rotate(angle);
      c.translate(0,-mouthY);
    }
    c.beginPath();
    c.arc(0,0,16,edge,Math.PI-edge,!jaw);
    c.strokeStyle='#c8f13c';
    c.lineWidth=2;
    c.stroke();
    c.clip();
    if(flipped)c.scale(-1,1);
    c.drawImage(portrait,-16,-16,32,32);
    c.restore();
  }
}
function drawPlayer(){
  let scale=1,rot=0;
  if(state==='dying'){
    const t=(performance.now()-player.death)/1000;
    rot=Math.sin(t*42)*.28;
    scale=Math.max(.1,1-t*.65);
  }
  // One bite per tile, with the same phase at each turn.
  const bite=.05+.48*Math.abs(Math.sin(Math.PI*(player.px+player.py)/TILE));
  ctx.save();
  ctx.translate(player.px,player.py);
  ctx.rotate(player.dir.a+rot);
  // Keep the profile upright when facing left.
  ctx.scale(scale,player.dir===dirs.left ? -scale : scale);
  if(portrait){
    drawProfile(ctx,bite-.05);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.arc(0,0,16,bite,Math.PI*2-bite);
  ctx.strokeStyle='#c8f13c';
  ctx.lineWidth=3;
  ctx.stroke();
  ctx.lineTo(2,0);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle='#c8f13c';
  ctx.fillRect(-16,-16,32,32);
  ctx.fillStyle='#100d2c';
  ctx.font='bold 14px DM Mono';
  ctx.textAlign='center';
  ctx.fillText(':D',0,5);
  ctx.restore();
}
function loop(now){const dt=Math.min(30,now-last);last=now;update(dt);draw();if(state!=='done')requestAnimationFrame(loop)}
function setDir(name){if(player&&state==='playing')player.next=dirs[name]}
document.addEventListener('keydown',e=>{
  if(state!=='playing' && state!=='paused')return;
  const keys={ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'up',w:'up',ArrowDown:'down',s:'down'};
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if(keys[key]){e.preventDefault();setDir(keys[key])}
  if(key===' ' && e.target.tagName!=='BUTTON'){
    e.preventDefault();
    if(!e.repeat)togglePause();
  }
});
gameCanvas.addEventListener('touchstart',e=>{
  touchStart=[e.touches[0].clientX,e.touches[0].clientY];
},{passive:true});
gameCanvas.addEventListener('touchend',e=>{
  if(!touchStart)return;
  const dx=e.changedTouches[0].clientX-touchStart[0],dy=e.changedTouches[0].clientY-touchStart[1];
  touchStart=null;
  if(Math.max(Math.abs(dx),Math.abs(dy))<12)return;
  setDir(Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up'));
},{passive:true});
function togglePause(){
  if(state==='playing'){
    pausedAt=performance.now();
    state='paused';
    $('#pauseBtn').textContent='RESUME';
  }else if(state==='paused'){
    last=performance.now();
    if(powerUntil>pausedAt)powerUntil+=last-pausedAt;
    state='playing';
    $('#pauseBtn').textContent='PAUSE';
  }
}
window.addEventListener('pagehide',()=>{if(preview.hidden)stopCamera()});
$('#cameraBtn').onclick=enableCamera;
$('#playDefaultBtn').onclick=()=>{portrait=null;startGame()};
$('#againBtn').onclick=startGame;
$('#newFaceBtn').onclick=()=>{
  portrait=null;
  captureCanvas.width=0;
  state='done';
  $('#gamePanel').hidden=true;
  $('#intro').hidden=false;
  window.scrollTo(0,0);
};
$('#pauseBtn').onclick=togglePause;$('#soundBtn').onclick=()=>{audioOn=!audioOn;$('#soundBtn').textContent=audioOn?'♪':'×'};
