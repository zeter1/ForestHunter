import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const packed=new Set(['guard-mesh.js','shore-boat.js','stash-kit.js','field-timber.js','akm.js','arsenal.js','bizon.js','eger.js','forest-boar.js','forest-boulder.js','forest-soil.js','conifer-shoot.js','understory.js','grom.js','sled.js','krot.js','sobol.js','taiga.js','view-sleeve.js','surface-impact-atlas-local.js']);
const filters=[],words=[];
let includeTests=false;
const usage='Usage: node scripts/code-map.mjs [--tests] [--file src/path|index.html (repeatable)] [symbol]';
const args=process.argv.slice(2);
function bad(message){console.error(message+'\n'+usage);process.exit(2);}
for(let i=0;i<args.length;i++){
  const arg=args[i];
  if(arg==='--help'){console.log(usage);process.exit(0);}
  if(arg==='--tests'){includeTests=true;continue;}
  if(arg==='--file'){
    const value=args[++i];
    if(!value||value.startsWith('--'))bad('--file requires a project-relative file or directory');
    const filter=value.replaceAll(String.fromCharCode(92),'/').replace(/\/$/,'').toLowerCase();
    if(!filter||(filter!=='index.html'&&!['src','tests'].some(base=>filter===base||filter.startsWith(base+'/')))||filter.split('/').includes('..'))bad('--file must be inside src or tests, or index.html');
    filters.push(filter);continue;
  }
  if(arg.startsWith('--'))bad('Unknown option: '+arg);
  words.push(arg);
}
const query=words.join(' ').toLowerCase();
function* walk(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    const path=join(dir,entry.name);
    if(entry.isDirectory())yield* walk(path);
    else if(/\.(?:js|mjs|css)$/.test(entry.name))yield path;
  }
}
function declarationRank(line){
  const name=/^\s*(?:(?:async\s+)?function\s+|class\s+|(?:const|let|var)\s+)([\w$]+)/.exec(line)?.[1]?.toLowerCase();
  const assignment=/^\s*(?:[\w$]+\.)+([\w$]+)\s*=/.exec(line)?.[1]?.toLowerCase();
  return name===query||assignment===query?2:name?.includes(query)||assignment?.includes(query)?1:0;
}
const results=[];
const bases=includeTests?['src','tests']:['src'];
if(filters.includes('index.html'))bases.push('index.html');
for(const base of bases){
  for(const file of base==='index.html'?[resolve(root,base)]:walk(resolve(root,base))){
    const path=relative(root,file).replaceAll(String.fromCharCode(92),'/');
    const lower=path.toLowerCase();
    if(filters.length&&!filters.some(f=>lower===f||lower.startsWith(f+'/')))continue;
    const size=statSync(file).size;
    if((path.startsWith('src/assets/')&&packed.has(path.split('/').at(-1)))||size>512000){
      if(!query||lower.includes(query))results.push({path,rank:-1,header:path+' [packed/large data; '+size+' bytes, not read]',matches:[]});
      continue;
    }
    const lines=readFileSync(file,'utf8').split(/\r?\n/);
    const count=lines.length-(lines.at(-1)===''?1:0);
    if(!query){results.push({path,rank:0,header:path+' ('+count+' lines)',matches:[]});continue;}
    const matches=[];
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      if(line.toLowerCase().includes(query))matches.push({line:i+1,text:line.trim().slice(0,160),rank:declarationRank(line)});
    }
    if(!matches.length&&!lower.includes(query))continue;
    matches.sort((a,b)=>b.rank-a.rank||a.line-b.line);
    results.push({path,rank:matches[0]?.rank??0,header:path+' ('+count+' lines, '+matches.length+' matches)',matches});
  }
}
if(query)results.sort((a,b)=>b.rank-a.rank||a.path.localeCompare(b.path));
for(const result of (query?results.slice(0,30):results)){
  console.log(result.header);
  for(const m of result.matches.slice(0,5))console.log('  '+m.line+': '+m.text);
  if(result.matches.length>5)console.log('  ... '+(result.matches.length-5)+' more');
}
if(query&&results.length>30)console.log('Result limit: 30 files. Refine the query or use --file.');
if(!results.length){console.log('No matches. Try a shorter symbol, check --file or add --tests.');process.exitCode=1;}
