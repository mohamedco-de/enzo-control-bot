const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {imageSize}=require('image-size');
const Zip=require('adm-zip');
const d=require('discord.js');
const y=require('./design');
const checksum=x=>crypto.createHash('sha256').update(x).digest('hex');
(async()=>{
 const client=new d.Client({intents:[]});
 for(const kind of ['pc','pack']){
  const p=y.panel(kind);
  const json=new d.MessagePayload({client},p).resolveBody().body;
  assert.equal(json.flags,d.MessageFlags.IsComponentsV2);
  assert.equal(json.components.length,2);
  assert.deepEqual([imageSize(p.files[0].attachment).width,imageSize(p.files[0].attachment).height],[1200,674]);
  assert.equal(json.allowed_mentions.parse.length,0);
 }
 const checks=[];
 for(const [category] of y.categoryTypes){
  const renders=new Set();
  for(let j=0;j<60;j++) renders.add(checksum(y.draw('تصميم',category,j,y.palettes[0],360,200)));
  assert.equal(renders.size,60);
  checks.push(category);
 }
 const {archive,sheet}=y.makePack('تصميم','store',y.palettes[8],2);
 assert.deepEqual([imageSize(sheet).width,imageSize(sheet).height],[1200,675]);
 const files=new Zip(archive).getEntries();
 assert.equal(files.length,8);
 assert.equal(imageSize(files.find(f=>f.name==='welcome-transparent.png').getData()).height,420);
 assert.equal(imageSize(files.find(f=>f.name==='server-avatar.png').getData()).width,512);
 const png=await y.wallpaper('Sample','ice','outline','center',140,'#FAFAFC');
 assert.deepEqual([imageSize(png).width,imageSize(png).height],[2560,1440]);
 const fromUpload=await y.wallpaper('تصميم','ice','glow','top',160,'#ABCDEF',png);
 assert.notEqual(checksum(png),checksum(fromUpload));
 const pack=new d.ModalBuilder(y.packModal('store')).toJSON();
 assert.equal(pack.components[1].component.options.length,25);
 assert.equal(new d.ModalBuilder(y.pcModal()).toJSON().components[4].component.type,19);
 assert.equal(Number(y.command.toJSON().default_member_permissions),Number(d.PermissionFlagsBits.ManageGuild));
 assert.deepEqual(y.command.toJSON().options.map(a=>a.name),['rooms','layout','panel']);
 console.log('OK: two V2 panels, modals, 25 palettes, 240 distinct pack variations by category, 8 ZIP files, 2560×1440 wallpaper and upload composition, admin-only setup.');
})().catch(e=>{ console.error(e);process.exitCode=1; });
