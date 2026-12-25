// Turns the house model's own files into a website that needs nothing from claude.ai or any other server.
//   node tools/build.mjs <model folder> <output folder>                      open site
//   HOUSE_PASSWORD='...' node tools/build.mjs <model folder> <output folder> locked site, every file encrypted
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import{fileURLToPath}from'node:url';import esbuild from 'esbuild';
const [src,out]=process.argv.slice(2),pw=process.env.HOUSE_PASSWORD||'',root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
if(!src||!out)throw Error('usage: build.mjs <model folder> <output folder>');
const nm=path.join(root,'node_modules');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});

// 1. One script file, with the 3D library inside it, so the site does not depend on another company's server.
//    Every picture or data address goes through HX(), which the locked site uses to hand over the unlocked copy.
const hx=c=>c.replace(/`url\(tex\/(\$\{[^}]+\})\.jpg\)`/g,'`url(${HX(`tex/$1.jpg`)})`').replace(/'url\((tex\/\w+\.jpg)\)'/g,"('url('+HX('$1')+')')").replace(/fetch\('([\w/-]+\.json)'\)/g,"fetch(HX('$1'))").replace(/\.src='(\w+\/)'\+(\w+)\+'(\.\w+)'/g,".src=HX('$1'+$2+'$3')");
const js=(await esbuild.build({stdin:{contents:"import{DefaultLoadingManager as M}from'three';M.setURLModifier(u=>HX(u));import'./app.js';",resolveDir:path.resolve(src)},nodePaths:[nm],bundle:true,minify:true,format:'esm',target:'es2022',write:false,
  plugins:[{name:'hx',setup(b){b.onLoad({filter:/app\.js$/},a=>{const c=hx(fs.readFileSync(a.path,'utf8'));if(/url\(tex\//.test(c))throw Error('A picture address in app.js is written in a new way. Teach hx() in build.mjs about it.');if(/fetch\((?!HX\()|\.src=['`"]/.test(c))throw Error('app.js loads a file in a new way. Teach hx() in build.mjs about it.');return{contents:c,loader:'js'}})}}]})).outputFiles[0].text;

// 2. The page: drop the outside font and library links, use local copies.
let html=fs.readFileSync(path.join(src,'index.html'),'utf8');
const cut=(re,what)=>{if(!re.test(html))throw Error('index.html changed: could not find '+what);html=html.replace(re,'')};
cut(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/,'the font link');cut(/<script type="importmap">[\s\S]*?<\/script>/,'the import map');cut(/<script type="module" src="app\.js"><\/script>/,'the app script');
const left=html.match(/(?:src|href)="https?:\/\/[^"]+"/g);if(left)console.warn('Links that leave the site:',left);
const robots='<meta name="robots" content="noindex,nofollow">';html=html.replace('</title>','</title>'+robots);
const files={};for(const w of[400,500,600])files[`fonts/jost-${w}.woff2`]=fs.readFileSync(path.join(nm,`@fontsource/jost/files/jost-latin-${w}-normal.woff2`));
for(const d of['tex','photos'])if(fs.existsSync(path.join(src,d)))for(const f of fs.readdirSync(path.join(src,d)))if(/\.(jpg|png|webp|json)$/.test(f))files[d+'/'+f]=fs.readFileSync(path.join(src,d,f));
for(const f of fs.readdirSync(src))if(/\.(png|jpg|webp|json)$/.test(f)&&!/^package/.test(f))files[f]=fs.readFileSync(path.join(src,f));
const css=url=>'<style>'+[400,500,600].map(w=>`@font-face{font-family:Jost;font-weight:${w};font-display:swap;src:url(${url(`fonts/jost-${w}.woff2`)}) format("woff2")}`).join('')+'</style>';
const put=(p,d)=>{p=path.join(out,p);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,d)};
put('robots.txt','User-agent: *\nDisallow: /\n');put('.nojekyll','');

if(!pw){
  const tag=crypto.createHash('sha256').update(js).digest('hex').slice(0,8);
  html=html.replace('</head>',css(p=>p)+'</head>').replace('</body>',()=>`<script>window.HX=u=>u</script><script type="module" src="app.${tag}.js"></script></body>`);
  put('index.html',html);put(`app.${tag}.js`,js);for(const f in files)put(f,files[f]);
}else{
  // 3. Locked. AES-256-GCM, key stretched from the password. File names and sizes are all that is visible.
  if(pw.length<8)throw Error('The password is too short.');   // the owner picks the password; longer is stronger, see README
  if(pw!==pw.trim().toLowerCase().replace(/[\s-]+/g,'-'))throw Error('Write the password in lower case with dashes between words. The password page turns what people type into that form.');
  const ITER=600000,salt=crypto.createHash('sha256').update('house-tour|'+pw).digest().subarray(0,16);   // same password, same salt: remembered devices keep working after an update
  const key=crypto.pbkdf2Sync(pw,salt,ITER,32,'sha256');
  // The nonce comes from the file's own contents, so an unchanged picture encrypts to the same bytes and an update only uploads what changed.
  const mac=(t,d)=>crypto.createHmac('sha256',key).update(t).update(d).digest();
  const enc=d=>{const iv=mac('nonce|',d).subarray(0,12),c=crypto.createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(d),c.final(),c.getAuthTag()])};
  const map={};for(const f in files){const n=`d/${mac('name|',files[f]).toString('hex').slice(0,16)}.bin`;map[f]=[n,files[f].length];put(n,enc(files[f]))}
  html=html.replace('</head>',css(p=>'@@'+p+'@@')+'</head>').replace('</body>',()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script></body>');
  put('d/page.bin',enc(Buffer.from(JSON.stringify({html,map}))));
  put('index.html',fs.readFileSync(path.join(root,'tools/lock.html'),'utf8').replace('@SALT@',salt.toString('base64')).replace('@ITER@',ITER));
}
let n=0,s=0;for(const f of fs.readdirSync(out,{recursive:true})){const t=fs.statSync(path.join(out,f));if(t.isFile()){n++;s+=t.size}}
console.log(`${pw?'Locked':'Open'} site: ${n} files, ${(s/1e6).toFixed(1)} MB`);
