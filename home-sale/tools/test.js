const fs=require('fs'),vm=require('vm'),http=require('http'),{chromium}=require('playwright'),assert=require('assert');
// اختبار كامل بمحاكاة خدمات جوجل. التشغيل: node home-sale/tools/test.js (يحتاج playwright)
const os=require('os'),path=require('path');const D=path.join(__dirname,'..')+'/',S=fs.mkdtempSync(path.join(os.tmpdir(),'home-sale-'));
const props={},cache={},files={};let rows=[];
let n=0;
const mk=b=>{const id='photoid_0000'+(++n);files[id]=b;return{getId:()=>id,setSharing(){},setTrashed(){delete files[id]}}};
const ctx={console,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>{assert(typeof v==='string'&&Buffer.byteLength(v)<9000);props[k]=v},getProperties:()=>({...props}),setProperties:o=>{for(const k in o){assert(typeof o[k]==='string'&&Buffer.byteLength(o[k])<9000);props[k]=o[k]}},deleteProperty:k=>delete props[k]})},
CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>cache[k]=v})},LockService:{getScriptLock:()=>({waitLock(){},tryLock:()=>true,releaseLock(){}})},
Drive:{Files:{create:(m,b)=>{if(!b){assert(/folder/.test(m.mimeType));return{id:'F'}}assert.deepEqual([...m.parents],['F']);return{id:mk(b.b).getId()}},update:(m,id)=>{assert(m.trashed);delete files[id]}},Permissions:{create:(p,id)=>assert(p.type==='anyone'&&files[id])}},
Utilities:{newBlob:(b,t,n)=>({b,getName:()=>n}),base64Decode:s=>Buffer.from(s,'base64'),formatDate:d=>new Date(+d+7200000).toISOString().slice(0,10)},ScriptApp:{getService:()=>({getUrl:()=>'http://localhost:8123/'})},
HtmlService:{createTemplateFromFile:f=>{const t={evaluate:()=>{const o={h:fs.readFileSync(D+f+'.html','utf8').replace('<?!= data ?>',()=>t.data),setTitle:()=>o,addMetaTag:(a,b)=>(o.h=o.h.replace('<head>',`<head><meta name="${a}" content="${b}">`),o)};return o}};return t}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(D+'Code.gs','utf8'),ctx);
assert.throws(()=>ctx.adminLoad('CHANGE-ME'));vm.runInContext("ADMIN_PASSWORD='testpass99'",ctx);
for(const f of Object.keys(ctx).filter(k=>/^admin/.test(k)))assert.throws(()=>ctx[f]('bad',{}),/كلمة السر/,f);
assert.equal(ctx.normalizePhone_('٠٥٩٩١٢٣٤٥٦'),'970599123456');assert.equal(ctx.normalizePhone_('+972 59-912-3456'),'972599123456');assert.equal(ctx.normalizePhone_('123'),'');
http.createServer((q,r)=>{const u=new URL(q.url,'http://x');r.setHeader('content-type','text/html;charset=utf-8');r.end(ctx.doGet({parameter:Object.fromEntries(u.searchParams)}).h)}).listen(8123);
// حركة الزوار على السيرفر: تكرار، رموز مزيفة، زيارات كثيرة، تنظيف الأيام القديمة، الحد بالساعة
{const T=(...a)=>vm.runInContext('track('+a.map(x=>JSON.stringify(x)).join()+')',ctx),st=()=>JSON.parse(props['stats:all']||'{}');
props['item:7']='{"id":7}';props['stats:2020-01-01']='{"v":9}';
T('bad id','m',['w']);T('abcdefghij','m','w');assert(!props.visits);
T('abcdefghij','m',['s7','o7','o7','o99','x','__proto__',null,'v']);T('abcdefghij','m',['o7','w']);
assert.deepEqual(st(),{v:1,s7:1,o7:1,w:1});assert(!props['stats:2020-01-01']);assert.deepEqual(JSON.parse(props.visits)[0].a,['o7','w']);
for(let i=0;i<600;i++)T(String(1e9+i),'d',['p7','g','c','b']);
assert(st().v<=500&&st().v>400);assert(JSON.parse(props.visits).length<=60);
for(const k of Object.keys(props))delete props[k];for(const k of Object.keys(cache))delete cache[k]}
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:375,height:760},isMobile:true,hasTouch:true});
await c.exposeFunction('__gas',(f,a)=>{try{return{v:ctx[f](...a)}}catch(e){return{e:e.message}}});
await c.addInitScript(()=>{const mk=(ok,bad)=>new Proxy({},{get:(_,k)=>k==='withSuccessHandler'?f=>mk(f,bad):k==='withFailureHandler'?f=>mk(ok,f):(...a)=>{__gas(k,a).then(r=>r.e?bad(new Error(r.e)):ok(r.v))}});window.google={script:{run:mk()}}});
await c.route(/googleusercontent|drive.google/,r=>{const id=r.request().url().match(/photoid_\d+/)[0];return files[id]?r.fulfill({contentType:'image/jpeg',body:files[id]}):r.fulfill({status:404})});
await c.route(/fonts\.googleapis/,r=>r.abort());
const p=await c.newPage();p.setDefaultTimeout(5000);global.P=p;const errs=[];p.on('pageerror',e=>errs.push(e.message));
// sample photos
const pic=async(col,t)=>{await p.setContent(`<body style="margin:0;background:${col};font:90px sans-serif;display:grid;place-items:center;height:100vh">${t}`);return p.screenshot()};
const A=await pic('#c98','صورة 1'),B=await pic('#89c','صورة 2');
await p.goto('http://localhost:8123/');assert(await p.getByText('لا توجد أغراض').isVisible());
assert(await p.locator('#top.bare').count());assert(!await p.locator('[data-wa]').first().isVisible());await p.goto('http://localhost:8123/?p=admin');
await p.fill('#pw','wrong');await p.click('#login button');await p.waitForSelector('#msg.bad');
await p.fill('#pw','testpass99');await p.click('#login button');await p.waitForSelector('#app:not([hidden])');
await p.fill('[name=whatsapp]','0599123456');await p.fill('[name=intro]','الدفع عند الاستلام.');await p.fill('[name=area]','غزة، الرمال');await p.click('#settings button');await p.getByText('تم حفظ الإعدادات').waitFor();
const add=async(nm,d,o,pr,ph)=>{const f=[...ph].map((x,i)=>({name:i+'.png',mimeType:'image/png',buffer:x}));if(f.length){await p.setInputFiles('#files',f);await p.waitForFunction(k=>document.querySelectorAll('#thumbs .thumb').length===k,f.length)}
await p.fill('[name=name]',nm);await p.fill('[name=description]',d);await p.fill('[name=oldPrice]',o);await p.fill('[name=price]',pr);const t=+await p.textContent('#total');await p.click('#save');await p.waitForFunction(k=>+document.querySelector('#total').textContent===k,t+1);await p.waitForFunction(()=>!document.querySelector('#app').inert)};
const F=()=>B;await add('طاولة </script><b>سفرة','خشب زان مع 6 كراسي، حالة ممتازة','٦٠٠','٤٠٠',[F('sofa'),F('dining')]);
await add('غسالة','تعمل بشكل ممتاز','','1,250.5',[F('curtains'),F('rug')]);
await add('مكتب','','200','150',[]);
await p.fill('[name=name]','x');await p.fill('[name=oldPrice]','5');await p.fill('[name=price]','9');await p.click('#save');await p.getByText('أعلى من السعر').waitFor();await p.waitForFunction(()=>!document.querySelector('#app').inert);
await p.locator('.item select:not(.place)').nth(0).selectOption('sold');await p.getByText('تم تغيير الحالة').waitFor();
await p.locator('.item select:not(.place)').nth(1).selectOption('reserved');await p.waitForTimeout(200);
await p.screenshot({path:S+'/admin.png',fullPage:true});
await p.waitForFunction(()=>document.querySelector('#msg').hidden);
const live=()=>p.waitForFunction(()=>!document.querySelector('#app').inert);fs.writeFileSync(S+'/a.png',A);const I=()=>S+'/a.png';
const drop=(sel,names)=>p.evaluate(([sel,names,b])=>{const u=Uint8Array.from(atob(b),c=>c.charCodeAt(0)),d=new DataTransfer();names.forEach(n=>d.items.add(new File([u],n,{type:n.endsWith('.png')?'image/png':'application/pdf'})));const z=document.querySelector(sel),f=t=>{const e=new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:d});z.dispatchEvent(e);return e.defaultPrevented};const o=f('dragover'),lit=z.classList.contains('over');return [o,lit,f('drop'),z.classList.contains('over')]},[sel,names,B.toString('base64')]);
// سحب وإفلات: خارج المربع، ملف ليس صورة، صور الصنف، ثم صور البانر
assert.deepEqual(await drop('h1',['a.png']),[true,false,true,false]);assert.match(await p.textContent('#msg'),/داخل المربع/);
await drop('#itemDrop',['a.pdf']);assert.match(await p.textContent('#msg'),/ملفات صور/);
assert.deepEqual(await drop('#itemDrop',['a.png','b.pdf','c.png']),[true,true,true,false]);await p.waitForFunction(()=>document.querySelectorAll('#thumbs .thumb').length===2&&!document.querySelector('#save').disabled);await p.screenshot({path:S+'/drop.png',fullPage:true});
for(let i=0;i<2;i++)await p.locator('#thumbs button',{hasText:'إزالة'}).first().click();
await drop('#bannerDrop',['a.png','b.png','c.png']);await p.waitForFunction(()=>document.querySelectorAll('#banner .thumb').length===3);await live();
const B0=JSON.parse(props.banner);await p.locator('#banner .thumb').nth(2).getByText('قدّمها').click();await live();assert.deepEqual(JSON.parse(props.banner),[B0[0],B0[2],B0[1]]);
await p.setInputFiles('#bannerFiles',[I('sofa')]);await p.waitForFunction(()=>document.querySelectorAll('#banner .thumb').length===4);await live();const dead=JSON.parse(props.banner)[3];
await p.locator('#banner .thumb').nth(3).locator('button').last().click();await p.locator('#banner .thumb').nth(3).locator('button').last().click();await p.waitForFunction(()=>document.querySelectorAll('#banner .thumb').length===3);await live();assert(!files[dead]);
await p.screenshot({path:S+'/admin.png',fullPage:true});
// edit: drop first photo
await p.locator('.item').nth(2).getByText('تعديل').click();await p.locator('#thumbs .thumb').first().getByText('إزالة').click();await p.fill('[name=price]','390');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#cancel').hidden&&!document.querySelector('#app').inert);
assert.equal(Object.keys(files).length,6);
await p.goto('http://localhost:8123/');assert.equal(await p.locator('.item').count(),3);assert(await p.locator('.item').last().getAttribute('class')==='item sold');
console.log(decodeURIComponent(await p.locator('.order').getAttribute('href')));
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),375);await p.waitForTimeout(1500);
await p.evaluate(()=>document.querySelectorAll('img').forEach(i=>i.loading='eager'));await p.waitForTimeout(500);
await p.screenshot({path:S+'/pub.png',fullPage:true});
const at=()=>p.evaluate(()=>[...document.querySelectorAll('#dots button')].findIndex(d=>d.getAttribute('aria-current')==='true'));
await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(300);await p.reload();await p.waitForTimeout(600);await p.locator('.hello [data-go]').click();await p.waitForTimeout(900);assert(Math.abs(await p.evaluate(()=>document.querySelector('#items').getBoundingClientRect().top))<3);assert.equal(await p.locator('footer a').getAttribute('href'),'https://wa.me/970599123456');assert.match(await p.textContent('#area'),/الرمال/);await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(300);const a0=await at();await p.evaluate(()=>{window.L=[];const s=performance.now();track.addEventListener('scroll',()=>L.push([Math.round(performance.now()-s),Math.round(track.scrollLeft)]))});await p.click('#next');await p.waitForTimeout(1000);console.log(a0,await at(),JSON.stringify(await p.evaluate(()=>[L.length,L[0],L.at(-1)])));assert.equal(await at(),(a0+1)%3,'next');await p.mouse.move(5,740);await p.waitForTimeout(7000);assert.equal(await at(),(a0+2)%3);await p.locator('#dots button').first().click();await p.waitForTimeout(1200);assert.equal(await at(),0);await p.click('#prev');await p.waitForTimeout(1200);assert.equal(await at(),2);
await p.reload();await p.evaluate(()=>scrollTo(0,900));await p.waitForTimeout(250);assert(await p.evaluate(()=>document.getAnimations().filter(a=>a.effect.target.closest('main')).length)>0);await p.waitForTimeout(1600);assert(await p.evaluate(()=>[...document.querySelectorAll('.item')].every(c=>getComputedStyle(c).opacity==='1')));
const dk=await b.newPage({viewport:{width:1300,height:900}});await dk.route(/googleusercontent/,r=>r.fulfill({contentType:'image/jpeg',body:files[r.request().url().match(/photoid_\d+/)[0]]}));await dk.route(/googleapis/,r=>r.abort());await dk.goto('http://localhost:8123/');await dk.waitForTimeout(2200);await dk.screenshot({path:S+'/desk.png',fullPage:true});await dk.close();
const bx=await p.locator('.photos').first().boundingBox();assert(Math.abs(bx.width-bx.height*1.2)<1);await p.evaluate(()=>{const s=document.querySelector('.strip');s.scrollLeft=-s.clientWidth});await p.waitForFunction(()=>document.querySelector('.count').textContent==='2 / 2');
// معرض الصنف: أسهم، صور مصغّرة، ثم الشاشة الكاملة وترجع البطاقة لنفس الصورة
const cd=p.locator('.item').first(),cnt=(q,w)=>p.waitForFunction(([q,w])=>document.querySelector(q).textContent===w,[q,w]);
await p.waitForTimeout(400);await cd.locator('.next').click();await cnt('.item .count','1 / 2');await cd.locator('.thumbs button').nth(1).click();await cnt('.item .count','2 / 2');assert.equal(await cd.locator('.thumbs button').nth(1).getAttribute('aria-current'),'true');
await p.waitForTimeout(500);await cd.locator('.strip button').nth(1).click();assert(await p.locator('dialog').isVisible());await cnt('dialog .count','2 / 2');await p.waitForTimeout(300);await p.screenshot({path:S+'/view.png'});
await p.locator('dialog .prev').click();await cnt('dialog .count','1 / 2');await p.waitForTimeout(500);await p.keyboard.press('ArrowLeft');await cnt('dialog .count','2 / 2');await p.waitForTimeout(500);await p.locator('dialog .thumbs button').first().click();await cnt('dialog .count','1 / 2');
await p.click('#close');assert(!await p.locator('dialog').isVisible());await cnt('.item .count','1 / 2');
// صاحب الموقع لا يُحسب، والزائر الجديد يُحسب مع ضغطاته
await p.waitForTimeout(1800);assert(!props['stats:all'],'owner is not counted');
const vc=await b.newContext({viewport:{width:375,height:760},isMobile:true,hasTouch:true});await vc.exposeFunction('__gas',(f,a)=>{ctx[f](...a)});await vc.addInitScript(()=>{window.google={script:{run:{withFailureHandler:()=>({track:(...a)=>__gas('track',a)})}}}});
await vc.route(/googleusercontent|googleapis|wa\.me|whatsapp/,r=>r.abort());const v=await vc.newPage();v.on('pageerror',e=>errs.push(e.message));await v.goto('http://localhost:8123/');
await v.locator('.hello [data-go]').click();await v.locator('.item').first().locator('.next').click();await v.waitForTimeout(600);await v.locator('.order').click();await v.waitForTimeout(400);
const vs=JSON.parse(props.visits)[0],now=JSON.parse(props['stats:all']);assert.equal(vs.d,'m');assert.deepEqual(vs.a.map(x=>x[0]),['g','p','o']);assert.equal(now.v,1);assert(now['s'+vs.a[1].slice(1)]>=1);
await v.reload();await v.waitForTimeout(1800);assert.equal(JSON.parse(props['stats:all']).v,now.v,'refresh is the same visit');await vc.close();
// ترتيب الأصناف: قائمة المكان، السحب بالماوس، السحب بالإصبع، ثم الصفحة العامة
await p.goto('http://localhost:8123/?p=admin');await p.waitForSelector('.item');
await p.waitForFunction(()=>/الزيارات: 1 /.test(document.querySelector('#sums').textContent));await p.selectOption('#period','all');assert.match(await p.locator('#clicks tbody tr').first().textContent(),/سفرة.*1$/);await p.click('#visitsBox summary');assert.match(await p.locator('#visits li').first().textContent(),/جوال.*شوف الأغراض، ثم فتح صور: غسالة، ثم ضغط اطلب/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),375);await p.screenshot({path:S+'/stats.png'});
const ids=()=>p.evaluate(()=>[...document.querySelectorAll('#items .item')].map(n=>+n.dataset.id)),order=async w=>{await p.waitForFunction(o=>!document.querySelector('#app').inert&&[...document.querySelectorAll('#items .item')].map(n=>n.dataset.id).join()===o,w.join(),{timeout:5000}).catch(()=>{});assert.deepEqual(await ids(),w);assert.deepEqual(JSON.parse(props.order),w)};
assert.deepEqual(await ids(),[3,2,1]);await p.locator('.place').nth(2).selectOption('0');await order([1,3,2]);
await p.locator('#items').scrollIntoViewIfNeeded();
const spot=async i=>{const r=await p.locator('.grip').nth(i).boundingBox();return [r.x+r.width/2,r.y+r.height/2]},rowTop=async i=>(await p.locator('#items .item').nth(i).boundingBox()).y;
await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));let g=await spot(2),to=await rowTop(0)+8;await p.mouse.move(...g);await p.mouse.down();await p.mouse.move(g[0],to,{steps:8});await p.waitForTimeout(120);await p.screenshot({path:S+'/drag.png'});await p.mouse.up();await order([2,1,3]);
await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));g=await spot(0);to=await rowTop(1)+130;const cdp=await p.context().newCDPSession(p),tch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y===undefined?[]:[{x:g[0],y}]});
await tch('touchStart',g[1]);for(let k=1;k<=8;k++)await tch('touchMove',g[1]+(to-g[1])*k/8);await p.waitForTimeout(120);await tch('touchEnd');await order([1,2,3]);
await p.locator('.place').nth(1).selectOption('0');await order([2,1,3]);
await p.goto('http://localhost:8123/');assert.deepEqual(await p.locator('.item h3').allTextContents(),['غسالة','طاولة </script><b>سفرة','مكتب']);
props.order='[2,1]';await p.goto('http://localhost:8123/?p=admin');await p.waitForSelector('.item');const del=p.locator('.item .danger').first();await del.click();assert.equal(Object.keys(props).filter(k=>/^item:/.test(k)).length,3);await p.locator('.item .danger').first().click();await p.waitForFunction(()=>document.querySelector('#total').textContent==='2');
assert.deepEqual(errs,[]);console.log('ALL OK, screenshots in '+S);await b.close();process.exit()})().catch(async e=>{console.error(e.stack.slice(0,500));console.log(await P.textContent('#msg',{timeout:300}).catch(()=>0));await P.screenshot({path:S+'/err.png'});process.exit(1)});
