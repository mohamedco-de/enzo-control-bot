const fs = require('node:fs/promises');
const path = require('node:path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const Zip = require('adm-zip');
// خطوط المشروع (assets/fonts) — بدونها النص العربي ما ينرسم أبداً لأن sans-serif ما فيه حروف عربية
(() => {
  try {
    const fsx = require('node:fs');
    const dir = path.join(__dirname, 'assets', 'fonts');
    for (const f of fsx.readdirSync(dir)) {
      if (!/\.(ttf|otf)$/i.test(f)) continue;
      try { GlobalFonts.registerFromPath(path.join(dir, f), f.replace(/\.[^.]+$/, '').split('-')[0]); } catch { /* خط تالف */ }
    }
  } catch { /* ما فيه مجلد خطوط */ }
})();
const localFonts = (() => { try { const fsx = require('node:fs'); return ['NotoSansArabic-Bold.ttf','NotoSansArabic-Regular.ttf','NotoSans-Bold.ttf'].every(f => fsx.existsSync(path.join(__dirname,'fonts',f))); } catch { return false; } })();
if (localFonts) {
  GlobalFonts.registerFromPath(path.join(__dirname,'fonts','NotoSansArabic-Bold.ttf'),'Studio Arabic');
  GlobalFonts.registerFromPath(path.join(__dirname,'fonts','NotoSansArabic-Regular.ttf'),'Studio Arabic');
  GlobalFonts.registerFromPath(path.join(__dirname,'fonts','NotoSans-Bold.ttf'),'Studio Latin');
}
const fontFamilies = new Set(GlobalFonts.families.map(f => f.family));
const AR_FONT = fontFamilies.has('Studio Arabic') ? '"Studio Arabic"' : fontFamilies.has('IBMPlexSansArabic') ? 'IBMPlexSansArabic' : fontFamilies.has('Alexandria') ? 'Alexandria' : 'sans-serif';
const LAT_FONT = fontFamilies.has('Studio Latin') ? '"Studio Latin"' : fontFamilies.has('Alexandria') ? 'Alexandria' : fontFamilies.has('DejaVuSans') ? 'DejaVuSans' : AR_FONT;
const TEXT_FONT = word => /[\u0600-\u06ff]/.test(word) ? AR_FONT : LAT_FONT;
const d = require('discord.js');
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } = d;
const categoryTypes = [
 ['avatars','سيرفر افتارات','تصميم بكج ناعم بتموجات حريرية ثلاثية الأبعاد مخصص لسيرفرات الافتارات والصور'],
 ['community','سيرفر كميونتي وأصدقاء','هوية بصرية فخمة بتموجات ثلاثية الأبعاد تناسب السيرفرات العامة والأصدقاء'],
 ['addons','سيرفر ادونس وفايف ام','تصميم احترافي ثلاثي الأبعاد مخصص لسيرفرات الفايف ام والساوندات والملحقات'],
 ['store','سيرفر متجر','بكج تجاري أنيق بستايلات المتاجر الهندسية والخطوط المتداخلة']
];
const palettes = [
 ['mono','أبيض وأسود','#f0f0f2','#8d919a','#131519'],['silver','فضي','#d1d7e1','#8899aa','#161a22'],['ash','رمادي','#c2bab9','#8d7975','#19181b'],
 ['navy','كحلي','#a4bfff','#526aaf','#10162d'],['blue','أزرق','#abd5ff','#327bd9','#111d33'],['ice','سماوي','#c5f1f9','#50abbe','#12242d'],
 ['cyan','تركوازي','#b8ffe9','#35aa97','#102924'],['green','أخضر','#baf5ae','#3e9965','#12281e'],['olive','زيتي','#e4e8a6','#829541','#202311'],
 ['mint','نعناعي','#d1ffe4','#62b89e','#142925'],['amber','عنبر','#ffe7b5','#bd7935','#291d15'],['gold','ذهبي','#ffedb8','#c3a054','#232018'],
 ['sand','بيج','#f6e2c9','#ad8b68','#26211e'],['copper','نحاسي','#ffe1cc','#b27151','#2a1918'],['orange','برتقالي','#ffce99','#ed8034','#281d14'],
 ['red','أحمر','#ffc1c9','#bb475d','#30141c'],['berry','توتي','#fec2e7','#b85b90','#2d1124'],['pink','وردي','#ffdcea','#c582a1','#2a1720'],
 ['rose','وردي غامق','#ffd0d6','#b45c73','#2a1620'],['lavender','لافندر','#e1d3ff','#9180c7','#201936'],['violet','بنفسجي','#e4caff','#9d63ce','#231732'],
 ['lilac','ليلكي','#efd3f4','#a57bb4','#24192c'],['teal','بترولي','#b9e9e9','#4d929a','#12262c'],['lime','ليموني','#ecfca3','#8ba048','#222513'],['cream','كريمي','#fff1cf','#af9c77','#221f18']
];
const effects = [['clean','عادي'],['glow','توهج'],['outline','حدود'],['shadow','ظل']];
const backgrounds = [['mono','أبيض وأسود'],['ice','جليدي'],['navy','كحلي'],['olive','زيتي']];
const accent = 0x90939d;
const flags = MessageFlags.IsComponentsV2;
const ephemeral = MessageFlags.Ephemeral;
const noMentions = { parse: [], repliedUser: false };
const attachment = file => ({type:13,file:{url:`attachment://${file}`}});
// Keep this module limited to Enzo Test, even if the host bot is in multiple guilds.
const enabledGuild = () => process.env.DESIGN_STUDIO_GUILD_ID || '';
function isEnabled(guildId) { return /^\d{17,22}$/.test(enabledGuild()) && guildId === enabledGuild(); }
let stateFile = path.resolve(process.env.DESIGN_STATE_FILE || './data/design-studio.json');
let statePromise; let io = Promise.resolve(); const busy = new Set();
const ico = (key) => /^\d{17,22}$/.test(process.env[`DESIGN_${key}_EMOJI`]||'') ? {id:process.env[`DESIGN_${key}_EMOJI`],name:key.toLowerCase()} : undefined;
function mark(key) { const e=ico(key); return e ? `<:${e.name}:${e.id}> ` : ''; }
function line(key, lines) { return lines.map(text=>mark(key)+text).join('\n'); }
const wallpaperLines = [
 '**مرحباً بك في استوديو تصميم خلفيات الديسكتوب**',
 '**اختر خلفية من المكتبة أو ارفع خلفيتك الخاصة**',
 '**أضف اسمك واختر لونه وحجمه ومكانه**',
 '**اختر من التأثيرات المتاحة قبل إنشاء الخلفية**',
 '**توصلك الخلفية بدقة عالية مباشرة في ديسكورد**',
 '**تظهر النتيجة لك أولاً وتختار إذا تبي تنشرها**',
 '**اضغط Design وابدأ تصميمك**'
];
const packLines = [
 '**مرحباً بك في استوديو تصميم هويات السيرفرات.**',
 'اختر من **4 أنواع سيرفرات** و **25 لوناً**.',
 'يشمل البكج: **بنر السيرفر، أفتار دائري، 4 أفتارات بوتات، خط فاصل، وصورة ترحيب شفافة**.',
 '**240 تنويع أصلي**، تتوزع على أنواع السيرفرات الأربعة. يتبدّل القالب داخل النوع قبل تكراره.',
 'اختر نوع سيرفرك، ثم اكتب الاسم وحدد اللون.',
 'يصلك البكج بصيغة **ZIP** في الخاص، أو في رد خاص لو رسائلك مقفلة.',
 '**بدون حد يومي**، تقدر تصمم بكج جديد وقت ما تحتاج.'
];
const c = (children, color) => ({type:17, ...(color == null ? {} : {accent_color:color}), components:children});
const text = (content) => ({type:10,content});
const media = (file, description) => ({type:12,items:[{media:{url:`attachment://${file}`}, description}]});
const row = (...components) => ({type:1,components});
const button = (id,label,key) => ({type:2,style:2,custom_id:id,...(label?{label}:{}),...(key&&ico(key)?{emoji:ico(key)}:{})});
const select = (id, placeholder, vals,key) => ({type:3,custom_id:id,placeholder,min_values:1,max_values:1,options:vals.map(([value,label,description])=>({value,label,...(description?{description}:{}),...(key&&ico(key)?{emoji:ico(key)}:{})}))});
function payload(components, files=[], privateReply=false) { return { flags:flags | (privateReply ? ephemeral : 0), components, files, allowedMentions:noMentions }; }
const appNames = {pc:'استوديو الخلفيات',pack:'استوديو الهوية'};
function panel(kind) {
 const name = `design-${kind}.png`;
 const brand = palettes.find(([k])=>k==='violet') || palettes[0];
 const asset = { attachment: draw('افتتاحية',kind,0,brand,1200,674,'panel'),name };
 if(kind==='pc') return payload([c([text(line('DOT',wallpaperLines)),media(name,'كنترول تصاميم، استوديو الخلفيات')],accent),row(button('ds:pc','Design','DRAW'),button('ds:help',ico('HELP') ? null : 'طريقة الاستخدام','HELP'))],[asset]);
 return payload([c([text(line('PIN',packLines))]),c([media(name,'كنترول تصاميم، استوديو الهوية'),row(select('ds:type','حدد نوع سيرفرك وانطلق بالتميز',categoryTypes,'TYPE'))])],[asset]);
}
function paint(ctx,w,h,label,kind,variant,palette,shape='banner',index=0) {
 const [, ,ink,mid,bg]=palette;
 if(shape==='divider'){
  ctx.save(); ctx.beginPath();
  if(typeof ctx.roundRect==='function'){ctx.roundRect(0,0,w,h,Math.min(h*0.34,w/2));}else{ctx.rect(0,0,w,h);}
  ctx.clip(); ctx.fillStyle='#1b1d24'; ctx.fillRect(0,0,w,h); ctx.restore();
  ctx.save(); ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.direction=/[\u0600-\u06ff]/.test(label)?'rtl':'ltr';
  ctx.fillStyle=ink; ctx.font=`bold ${Math.floor(h*0.42)}px ${TEXT_FONT(label)}`; ctx.fillText(label,w/2,h*0.53,w*0.6); ctx.restore();
  return;
 }
 const scale=Math.min(w,h); const rotate=variant%6; const profile=Math.floor(variant/6)%10; const hasBackground=shape!=='welcome'&&shape!=='avatar';
 if(hasBackground){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,bg);g.addColorStop(.7,'#1b1d24');g.addColorStop(1,mid);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
 ctx.save(); if(shape==='avatar'){ctx.beginPath();ctx.arc(w/2,h/2,w*.46,0,2*Math.PI);ctx.clip();ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);}
 const waves=(kind==='store'?4:kind==='addons'?7:5)+(profile%3);
 const g=ctx.createLinearGradient(w*.20,h,w*.78,0);g.addColorStop(0,bg);g.addColorStop(.37,mid);g.addColorStop(.69,ink);g.addColorStop(1,'#30323a');
 ctx.globalAlpha=shape==='panel'?.82:.64; ctx.strokeStyle=g; ctx.lineCap='round';
 for(let j=0;j<waves;j++){ctx.beginPath();ctx.lineWidth=Math.max(2,scale*(j===0?.080+profile*.004:.012+(profile%4)*.003));const move=(j-(waves-1)/2)*scale*.06;ctx.moveTo(w*.10,h*.78+move);ctx.bezierCurveTo(w*(.18+rotate*.018),h*.15+move,w*.38,h*(.91-rotate*.08-profile*.014)+move,w*.53,h*.43+move);ctx.bezierCurveTo(w*(.64+profile*.009),h*(.03+profile*.014)+move,w*.83,h*(.48-profile*.018)+move,w*.88,h*.19+move);ctx.stroke();}
 ctx.globalAlpha=1;
 if(shape!=='divider'){
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink;ctx.shadowColor=bg;ctx.shadowBlur=scale*.05;
   const words=shape==='panel'?['كنترول','تصاميم']:[shape==='bot'?`${label} · ${index}`:label];
   ctx.direction=/[\u0600-\u06ff]/.test(words[0])?'rtl':'ltr';
   const sz=shape==='panel'?scale*.18:Math.min(scale*.24,w*.82/(Math.max(4,[...words[0]].length)*.58));ctx.font=`bold ${Math.floor(sz)}px ${TEXT_FONT(words[0])}`;
   words.forEach((word,j)=>ctx.fillText(word,w/2,h*(shape==='panel'?.37+j*.23:.51),w*.84));
   if(shape==='panel'){ctx.font=`bold ${Math.floor(scale*.052)}px ${TEXT_FONT(appNames[kind])}`;ctx.fillText(appNames[kind],w/2,h*.80,w*.8);}
 }
 ctx.restore();
}
function draw(label,kind,variant,palette,w,h,shape='banner',index=0){const canvas=createCanvas(w,h);paint(canvas.getContext('2d'),w,h,label,kind,variant,palette,shape,index);return canvas.toBuffer('image/png');}
function part(label,kind,variant,palette,w,h,shape,index){const canvas=createCanvas(w,h);paint(canvas.getContext('2d'),w,h,label,kind,variant,palette,shape,index);return canvas;}
function clipRound(ctx,x,y,w,h,r){ctx.beginPath();if(typeof ctx.roundRect==='function')ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);ctx.clip();}
function iconDisc(ctx,cx,cy,r){ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fillStyle='#302848';ctx.fill();ctx.strokeStyle='rgba(212,202,240,.95)';ctx.lineWidth=3;ctx.stroke();}
function iconBox(ctx,cx,cy,r){const s=r*1.02,x0=cx-s/2,y0=cy-s*.42,x1=cx+s/2,y1=cy+s*.5;ctx.strokeStyle='#f6f4ff';ctx.lineWidth=2.6;ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);const yl=y0+(y1-y0)*.34;ctx.moveTo(x0,yl);ctx.lineTo(x1,yl);ctx.moveTo(cx,y0);ctx.lineTo(cx,yl);ctx.stroke();}
function iconMonitor(ctx,cx,cy,r){const s=r*1.1;ctx.strokeStyle='#f6f4ff';ctx.lineWidth=2.6;ctx.beginPath();ctx.rect(cx-s*.44,cy-s*.38,s*.88,s*.56);ctx.moveTo(cx,cy+s*.18);ctx.lineTo(cx,cy+s*.42);ctx.moveTo(cx-s*.22,cy+s*.42);ctx.lineTo(cx+s*.22,cy+s*.42);ctx.stroke();}
function iconStar(ctx,cx,cy,r){ctx.fillStyle='#f6f4ff';ctx.beginPath();for(let i=0;i<8;i++){const a=Math.PI/2+i*Math.PI/4,rr=(i%2===0)?r*.52:r*.16,x=cx+rr*Math.cos(a),y=cy-rr*Math.sin(a);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}ctx.closePath();ctx.fill();}
function iconHelp(ctx,cx,cy,r){ctx.fillStyle='#f6f4ff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`bold ${Math.floor(r*1.05)}px "Studio Latin"`;ctx.fillText('?',cx,cy+1);}
function gallerySheet(name,kind,pal,variant){
 const W=1200,H=675,cv=createCanvas(W,H),ctx=cv.getContext('2d');
 const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,'#7f69a4');g.addColorStop(1,'#3f3260');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 for(const [cx,cy,r,c,a] of [[-60,90,520,'#b29cd0',.5],[980,-40,470,'#aa94c8',.45],[1120,640,520,'#9680ba',.4]]){
  const rg=ctx.createRadialGradient(cx,cy,0,cx,cy,r);rg.addColorStop(0,c);rg.addColorStop(.65,'rgba(150,128,186,.35)');rg.addColorStop(1,'rgba(150,128,186,0)');
  ctx.globalAlpha=a;ctx.fillStyle=rg;ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;
 }
 const banner=part(name,kind,variant,pal,1200,675,'banner');
 ctx.save();clipRound(ctx,102,67,654,368,26);ctx.drawImage(banner,102,67,654,368);ctx.restore();
 const av=part(name,kind,variant,pal,512,512,'avatar');
 ctx.save();ctx.beginPath();ctx.arc(1005,245,126,0,Math.PI*2);ctx.clip();ctx.drawImage(av,879,119,252,252);ctx.restore();
 ctx.beginPath();ctx.arc(1005,245,129,0,Math.PI*2);ctx.strokeStyle='rgba(248,246,255,.95)';ctx.lineWidth=4;ctx.stroke();
 [iconBox,iconMonitor,iconStar,iconHelp].forEach((fn,i)=>{const cx=189+i*125;iconDisc(ctx,cx,504,52);ctx.save();fn(ctx,cx,504,52);ctx.restore();});
 const dv=part(name,kind,variant,pal,1200,80,'divider');
 ctx.save();clipRound(ctx,102,586,654,58,14);ctx.fillStyle='#1b1d24';ctx.fillRect(102,586,654,58);ctx.restore();
 ctx.drawImage(dv,102,593,654,44);
 ctx.save();clipRound(ctx,775,456,379,188,16);ctx.fillStyle='#141220';ctx.fillRect(775,456,379,188);ctx.restore();
 const wc=part(name,kind,variant,pal,1100,420,'welcome');
 const wr=Math.min(379/1100,188/420),ww=1100*wr,wh=420*wr,wx=775+(379-ww)/2,wy=456+(188-wh)/2;
 ctx.save();clipRound(ctx,wx,wy,ww,wh,16);ctx.drawImage(wc,wx,wy,ww,wh);ctx.restore();
 return cv.toBuffer('image/png');
}
function makePack(name,kind,pal,variant) {
 const zip=new Zip(); const dims=[['server-banner.png',1200,675,'banner'],['server-avatar.png',512,512,'avatar'],...Array.from({length:4},(_,j)=>[`bot-${j+1}.png`,512,512,'bot',j+1]),['divider.png',1200,80,'divider'],['welcome-transparent.png',1100,420,'welcome']];
 for(const [file,w,h,shape,j] of dims)zip.addFile(file,draw(name,kind,variant,pal,w,h,shape,j));
 return {archive:zip.toBuffer(), preview:draw(name,kind,variant,pal,1200,675,'banner'), sheet:gallerySheet(name,kind,pal,variant)};
}
async function wallpaper(name, background, effect, position, size, shade, uploaded) {
 const w=2560,h=1440; const canvas=createCanvas(w,h),ctx=canvas.getContext('2d');
 if(uploaded){const image=await loadImage(uploaded); if(!image.width || !image.height || image.width*image.height>30_000_000) throw new Error('حجم الصورة أكبر من المسموح.');const r=Math.max(w/image.width,h/image.height);ctx.drawImage(image,(w-image.width*r)/2,(h-image.height*r)/2,image.width*r,image.height*r);}
 else { const base=await loadImage(draw('', 'pc', background==='ice'?1:2,palettes.find(x=>x[0]===background)||palettes[0],w,h));ctx.drawImage(base,0,0); }
 ctx.fillStyle=/^#[0-9a-f]{6}$/i.test(shade)?shade:'#f5f6f8';ctx.font=`bold ${size}px ${TEXT_FONT(name)}`;ctx.direction=/[\u0600-\u06ff]/.test(name)?'rtl':'ltr';ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowColor='rgba(0,0,0,.85)';ctx.shadowBlur=effect==='shadow'?28:0;if(effect==='glow'){ctx.shadowBlur=45;ctx.shadowColor=ctx.fillStyle;}
 const [x,y]=position==='top'?[.5,.18]:position==='left'?[.23,.75]:position==='right'?[.77,.75]:[.50,.60];
 if(effect==='outline'){ctx.lineWidth=10;ctx.strokeStyle='#14161b';ctx.strokeText(name,w*x,h*y,w*.42);}
 ctx.fillText(name,w*x,h*y,w*.42);return canvas.toBuffer('image/png');
}
function gallerySample(kind,user,palette,serverType,name='preview.png'){
 const mention = `<@${user}>`;
 const lead = kind==='pc' ? `### تصميم جديد\n**المصمم** ${mention}\n**خلفية ديسكتوب بدقة \u20662560×1440\u2069**` : `${mention}\n${mark('PIN')}اللون: **${palette}**\n${mark('PIN')}نوع السيرفر: **${serverType}**`;
 return [c([text(lead),media(name,kind==='pc'?'خلفية ديسكتوب':'معاينة هوية السيرفر')],kind==='pc'?accent:undefined)];
}
function input(id,label,opt={}) {
 return {type:18,label,component:{type:4,custom_id:id,style:1,required:opt.required!==false,max_length:opt.max||40,...(opt.value?{value:opt.value}:{}),...(opt.placeholder?{placeholder:opt.placeholder}:{})}};
}
function pick(id,label,values) { return {type:18,label,component:{...select(id,label,values),required:true}}; }
function mod(id,title,components){return {custom_id:id,title,components};}
const packModal=type=>mod(`ds:pack:${type}`,'تصميم هوية السيرفر',[input('name','اسم السيرفر'),pick('color','اللون',palettes.map(([id,label])=>[id,label]))]);
const pcModal=()=>mod('ds:wall','تصميم خلفية ديسكتوب',[
 input('name','الاسم'),pick('bg','الخلفية',backgrounds),pick('effect','التأثير',effects),
 input('settings','اللون / الحجم / الموقع',{value:'#F5F6F8 / 140 / center',max:45}),
 {type:18,label:'أو ارفع صورة (PNG/JPEG)',component:{type:19,custom_id:'file',required:false,min_values:0,max_values:1}}
]);
const nameWallModal=()=>mod('ds:wall2','Design Your Wallpaper',[input('name','Your Name (English only / انقلش فقط)',{placeholder:'e.g. Khaled',max:30})]);
const posts = new Map();
const nameOf = s=>s.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g,'').trim().slice(0,40);
const when=(i,test)=>i.memberPermissions?.has(test);
async function getState(){
 if(!statePromise) statePromise=(async()=>{try{return JSON.parse(await fs.readFile(stateFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return {guilds:{},users:{},cycles:{}};}})();
 return statePromise;
}
function update(fn) {
 const op=io.then(async()=>{const prev=await getState();const next=structuredClone(prev);const result=fn(next);await fs.mkdir(path.dirname(stateFile),{recursive:true});const tmp=stateFile+'.tmp';await fs.writeFile(tmp,JSON.stringify(next),{mode:0o600});await fs.rename(tmp,stateFile);statePromise=Promise.resolve(next);return result;});io=op.catch(()=>{});return op;
}
async function validateStatePath(){
 if(!process.env.DESIGN_STATE_FILE || !path.isAbsolute(process.env.DESIGN_STATE_FILE))throw Error('Configure an absolute, dedicated design state file.');
 const dir=path.dirname(stateFile); await fs.mkdir(dir,{recursive:true});
 const base=path.join(dir,`.design-write-check-${process.pid}-${Date.now()}`);
 try{ await fs.writeFile(base,'design-state-check',{mode:0o600,flag:'wx'}); await fs.rename(base,base+'.renamed'); if(await fs.readFile(base+'.renamed','utf8')!=='design-state-check')throw Error('State readback failed'); await getState(); }
 finally{ await fs.rm(base,{force:true}); await fs.rm(base+'.renamed',{force:true}); }
 return true;
}
const command = new SlashCommandBuilder().setName('design-studio').setDescription('استوديو التصميم').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
 .addSubcommand(s=>s.setName('rooms').setDescription('ربط رومات استوديو التصميم').addChannelOption(o=>o.setName('wallpapers').setDescription('روم لوحة الخلفيات').addChannelTypes(ChannelType.GuildText).setRequired(true)).addChannelOption(o=>o.setName('packs').setDescription('روم لوحة الهويات').addChannelTypes(ChannelType.GuildText).setRequired(true)).addChannelOption(o=>o.setName('gallery').setDescription('روم نتائج التصاميم').addChannelTypes(ChannelType.GuildText).setRequired(true)))
 .addSubcommand(s=>s.setName('layout').setDescription('ترتيب رومات الاستوديو في قسم واحد').addStringOption(o=>o.setName('category').setDescription('اسم القسم').setRequired(false)))
 .addSubcommand(s=>s.setName('panel').setDescription('نشر اللوحة في الروم المربوط بها').addStringOption(o=>o.setName('kind').setDescription('اختيار اللوحة').addChoices({name:'خلفيات الديسكتوب',value:'pc'},{name:'هويات السيرفرات',value:'pack'}).setRequired(true)));
function canSend(channel,guild){return channel?.guildId===guild.id && channel?.type===ChannelType.GuildText && channel.permissionsFor(guild.members.me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles]);}
async function readImage(f) {
 if (!f) return;
 const u = new URL(f.url), max=6*1024*1024;
 if (u.protocol!=='https:' || u.username || u.password || u.port || !['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname) || !/^\/attachments\/\d+\/\d+\//.test(u.pathname) || !Number.isFinite(f.size) || f.size>max) throw new Error('ارفع PNG أو JPEG بحجم 6 ميغابايت أو أقل.');
 const res=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!res.ok || !res.body) throw new Error('تعذر فتح الصورة المرفوعة.');
 const read=res.body.getReader(); let bytes=0; const chunks=[];
 try { while(true){const a=await read.read(); if(a.done)break;bytes+=a.value.length;if(bytes>max)throw new Error('الصورة أكبر من 6 ميغابايت.');chunks.push(a.value);} } finally {await read.cancel().catch(()=>{});}
 const result=Buffer.concat(chunks);let info;
 try{info=require('image-size').imageSize(result);}catch{throw new Error('الصورة غير صالحة.');}
 if(!['jpg','png'].includes(info.type)||info.width*info.height>25_000_000)throw new Error('ارفع PNG أو JPEG بدقة أقل من 25 مليون بكسل.');
 return result;
}
function setupError(i,message){return i.reply({content:message,flags:ephemeral,allowedMentions:noMentions});}
function stagePost(i,kind,bytes,option={}) {
 for (const [id,r] of posts) if(Date.now()>r.expires) posts.delete(id);
 if(posts.size>=12)posts.delete(posts.keys().next().value);
 if(bytes.length>8*1024*1024)return [];
 posts.set(i.id,{kind,bytes,option,user:i.user.id,guild:i.guildId,expires:Date.now()+5*60*1000});
 return [row(button(`ds:post:${i.id}`,'نشر في روم التصاميم'))];
}
async function handle(i){
 const action=i.customId||'';
 if(!action.startsWith('ds:') && i.commandName!=='design-studio')return false;
 if(!i.inGuild() || !isEnabled(i.guildId))return true;
 try{
  const state=await getState();const rooms=state.guilds[i.guildId];
  if(i.isChatInputCommand()){
   if(!when(i,PermissionFlagsBits.ManageGuild)){await setupError(i,'تحتاج صلاحية إدارة السيرفر.');return true;}
   if(i.options.getSubcommand()==='rooms'){
    const pc=i.options.getChannel('wallpapers'),pack=i.options.getChannel('packs'),gallery=i.options.getChannel('gallery');
    if(new Set([pc.id,pack.id,gallery.id]).size!==3 || ![pc,pack,gallery].every(ch=>canSend(ch,i.guild))){await setupError(i,'اختر 3 رومات مختلفة يستطيع البوت أن يرسل فيها ويرفق صور.');return true;}
    await update(s=>{s.guilds[i.guildId]={pc:pc.id,pack:pack.id,gallery:gallery.id};});await setupError(i,'تم ربط الرومات. لم أنشر اللوحات.');return true;
   }
   if(i.options.getSubcommand()==='layout'){
    if(!rooms){await setupError(i,'اربط الرومات أولاً.');return true;}
    const title=(i.options.getString('category')||'Design Ur pack now').trim().slice(0,90)||'Design Ur pack now';
    await i.deferReply({flags:ephemeral});
    let cat=i.guild.channels.cache.find(ch=>ch.type===ChannelType.GuildCategory&&ch.name===title);
    if(!cat)cat=await i.guild.channels.create({name:title,type:ChannelType.GuildCategory,reason:'design studio layout'});
    let pos=0;
    for(const id of [rooms.pack,rooms.pc,rooms.gallery]){const ch=await i.guild.channels.fetch(id);await ch.setParent(cat.id,{lockPermissions:false});await ch.setPosition(pos++);}
    await i.editReply(`تم ترتيب الرومات في قسم ${title}: التصميم، الخلفيات، التصاميم.`);
    return true;
   }
   const kind=i.options.getString('kind');const channel=rooms?.[kind]?await i.guild.channels.fetch(rooms[kind]):null;
   if(!canSend(channel,i.guild)){await setupError(i,'اربط الرومات أولاً وتأكد من صلاحيات البوت.');return true;}
   await i.deferReply({flags:ephemeral});await channel.send(panel(kind));await i.editReply({content:'اننشرت اللوحة في الروم المربوط بها.'});return true;
  }
  if(action.startsWith('ds:post:')&&i.isButton()){
   const key=action.split(':')[2];const job=posts.get(key);
   if(!job||job.user!==i.user.id||job.guild!==i.guildId||Date.now()>job.expires){await setupError(i,'انتهى رابط النشر.');return true;}
   posts.delete(key);await i.deferReply({flags:ephemeral});
   const channel=rooms?.gallery?await i.guild.channels.fetch(rooms.gallery):null;
   if(!canSend(channel,i.guild)){await i.editReply('روم التصاميم غير مربوط أو البوت لا يملك صلاحية فيه.');return true;}
   await channel.send(payload(gallerySample(job.kind,job.user,job.option.color,job.option.type),[{name:'preview.png',attachment:job.bytes}]));await i.editReply('تم نشر المعاينة في روم التصاميم.');return true;
  }
  const pcAction=['ds:pc','ds:help','ds:wall','ds:wall2'].includes(action);
  if (rooms?.[pcAction?'pc':'pack']!==i.channelId) { await setupError(i,'افتح لوحة التصميم من الروم المخصص لها.'); return true; }
  if(i.isButton()&&action==='ds:help'){await setupError(i,'اضغط Design، اكتب الاسم واختر خلفية وتأثير. تقدر ترفع PNG أو JPEG. اكتب إعداداتك بالشكل: #F5F6F8 / 140 / center. المواقع: top، center، left، right.');return true;}
  if(i.isButton()&&action==='ds:pc'){await i.showModal(nameWallModal());return true;}
  if(i.isStringSelectMenu()&&action==='ds:type'&&categoryTypes.some(([k])=>k===i.values[0])){await i.showModal(packModal(i.values[0]));return true;}
  if(!i.isModalSubmit())return true;
  const name=nameOf(i.fields.getTextInputValue('name'));
  if(!name){await setupError(i,'اكتب اسماً صالحاً للتصميم.');return true;}
  const lock=`${i.guildId}:${i.user.id}`;
  if(busy.has(lock)||busy.size>=3){await setupError(i,'التصميم مشغول الآن. جرّب بعد لحظة.');return true;}
  busy.add(lock);
  try{
   if(action==='ds:wall2'){
    await i.deferReply({flags:ephemeral});
    const bytes=await wallpaper(name,'navy','clean','center',140,'#F5F6F8',null);
    await i.editReply(payload([c([text('**Wallpaper ready**'),media('wallpaper.png','desktop wallpaper')],accent),...stagePost(i,'pc',bytes)],[{attachment:bytes,name:'wallpaper.png'}]));return true;
   }
   if(action==='ds:wall'){
    const bg=i.fields.getStringSelectValues('bg')[0],fx=i.fields.getStringSelectValues('effect')[0];
    const controls=i.fields.getTextInputValue('settings').trim().match(/^(#[0-9a-f]{6})\s*\/\s*(\d{2,3})\s*\/\s*(top|center|left|right)$/i);
    if(!controls||+controls[2]<30||+controls[2]>320){await setupError(i,'تأكد من الإعدادات: #F5F6F8 / 140 / center. الحجم من 30 إلى 320.');return true;}
    await i.deferReply({flags:ephemeral});
    const file=i.fields.getUploadedFiles('file',false)?.first();
    const bytes=await wallpaper(name,bg,fx,controls[3].toLowerCase(),+controls[2],controls[1],await readImage(file));
    if(bytes.length>8*1024*1024){await i.editReply('الصورة النهائية أكبر من حد الإرفاق. جرّب خلفية أبسط.');return true;}
    await i.editReply(payload([c([text('**خلفيتك جاهزة**'),media('wallpaper.png','خلفية ديسكتوب')],accent),...stagePost(i,'pc',bytes)],[{attachment:bytes,name:'wallpaper.png'}]));return true;
   }
   if(action.startsWith('ds:pack:')){
    const type=categoryTypes.find(([k])=>k===action.split(':')[2]);const pal=palettes.find(([k])=>k===i.fields.getStringSelectValues('color')[0]);if(!type||!pal)return true;
    await i.deferReply({flags:ephemeral});
    const cycle=`${i.guildId}:${type[0]}`; const variant=(await update(s=>{const n=s.cycles[cycle]||0;s.cycles[cycle]=(n+1)%60;return n;}));
    const {archive,sheet:card}=makePack(name,type[0],pal,variant);
    const file={attachment:archive,name:'server-brand-pack.zip'};let inDm=false;
    try{await i.user.send({content:'بكج هوية السيرفر جاهز.',files:[file],allowedMentions:noMentions});inDm=true;}catch{}
    await i.editReply(payload([c([text(inDm?'**أرسلت البكج في الخاص.**':'**البكج مرفق هنا لأن الخاص مغلق.**'),media('sheet.png','معاينة الهوية'),...(inDm?[]:[attachment(file.name)])]),...stagePost(i,'pack',card,{color:pal[1],type:type[1]})],[{attachment:card,name:'sheet.png'},...(inDm?[]:[file])]));
    return true;
   }
  } finally{busy.delete(lock);}
 }catch(e){
  const message=typeof e?.message==='string'&&/^[\u0600-\u06ff]/u.test(e.message)?e.message:'ما قدرت أكمل التصميم. جرّب مرة ثانية.';
  if(i.deferred||i.replied) await i.editReply({content:message}).catch(()=>{});else await setupError(i,message).catch(()=>{});
 }
 return true;
}
module.exports={command,handle,isEnabled,validateStatePath,panel,makePack,wallpaper,packModal,pcModal,gallerySample,palettes,categoryTypes,draw};
