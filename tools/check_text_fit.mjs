// Measure HSK 1 text with the shipped fonts in Chromium. node tools/check_text_fit.mjs
// Widths are native pixels (270-wide games) or theatre units (390-wide); the school sheet varies with height.
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = new URL('../', import.meta.url), read = p => readFileSync(new URL(p, root));
const json = p => JSON.parse(read(p));
const stages = json('data/stages.json').filter((s) => s.level === 1), short = json('data/short.json'), fixes = json('data/fixes.json'), hanzi = Object.fromEntries(json('data/hanzi.json').map(h => [h.c, h])), theatre = json('data/theatre.json'), teach = json('data/teach.json');
const chars = [...new Set(stages.flatMap(s => [...s.chars]))];
const words = [...new Map(stages.flatMap(s => s.words).map(w => [w.w, { ...w, ...fixes.words[w.w] }])).values()];
const input = { chars: chars.map(c => ({ c, en: short.chars[c], def: fixes.chars[c]?.def ?? hanzi[c]?.en?.slice(0, 3), teach: teach[c]?.say ?? [], th: theatre.chars[c] })), words: words.map(w => ({ ...w, en: short.words[w.w], def: w.def ?? w.en?.slice(0, 3) })), stages, tags: theatre.tags };
const font = (name, file, weight = 'normal', style = 'normal') => `@font-face{font-family:${name};src:url(data:font/woff2;base64,${read(file).toString('base64')});font-weight:${weight};font-style:${style}}`;
const css = font('Pix','pixel/art/out/pixel12.ttf') + font('Serif','pixel/art/out/th-serif-600.woff2','600') + font('Serif','pixel/art/out/th-serif-italic.woff2','normal','italic') + font('Kai','pixel/art/out/kai.woff2');
const script = `
(async () => {
const D = ${JSON.stringify(input).replaceAll('<', '\\u003c')};
await Promise.all([document.fonts.load('12px Pix'), document.fonts.load('600 18px Serif'), document.fonts.load('italic 19px Serif'), document.fonts.load('23px Kai')]);
const g = document.createElement('canvas').getContext('2d'), rows = {};
const width = (s,f) => { g.font=f; return g.measureText(String(s ?? '')).width; };
const add = (place,key,s,f,room,handling) => { if (!s) return; const w=width(s,f); (rows[place]??=[]).push({key,text:s,width:+w.toFixed(1),room,ratio:+(w/room).toFixed(2),handling}); };
const wrap = (s,f,room) => { let out=[],line=''; for(const word of String(s).split(/\\s+/).filter(Boolean)){let t=line?line+' '+word:word;if(line && width(t,f)>room){out.push(line);line=word}else line=t} if(line)out.push(line);return out; };
const pyWidth = s => [...String(s ?? '').normalize('NFC')].reduce((n,c) => { const d=c.normalize('NFD'); let base=d.replace(/[\u0300-\u036f]/g,''); if(d.includes('\u0308')) base='ü'; if(base==='i' && d!==c) base='ı'; return n+Math.ceil(width(base,'12px Pix')); },0);
const full = (d,max=64) => {let a=[];for(const x of d ?? []) {if(a.length && [...a,x].join('; ').length>max) break;a.push(x)}return a.join('; ')};
for(const w of D.words){
 add('fight band',w.w,w.en,'12px Pix',174,'24px if it fits; otherwise 12px, ellipsis');
 add('lantern toast',w.w,w.en,'12px Pix',150,'ellipsis');
 add('crane band',w.w,w.en,'12px Pix',204,'24px if it fits; otherwise 12px, ellipsis');
 add('scribe line',w.w,w.en,'12px Pix',248,'24px if it fits; otherwise 12px, ellipsis');
 for(const [height,sheet] of [[480,211],[584,252]]) add('hall word '+height,w.w,w.en,'9px Pix',Math.max(10,sheet-20-[...w.w].length*15-4-pyWidth(w.p)-6-13),'shrinks to 9px, then moves to a new line; assumes audio');
 add('hall recall',w.w,full(w.def,40),'12px Pix',Math.max(1,232-pyWidth(w.p)),'full definition; falls back to short gloss if needed');
 add('theatre ledge',w.w,w.en,'italic 13px Serif',240,'shrinks from 23px to 13px');
 const seals=wrap(w.en,'600 13px Serif',54); add('theatre seal lines',w.w,seals.join(' / '),'600 13px Serif',54*3,'wrap to 3 lines; shrink long words');
 add('result word',w.w,w.en,'12px Pix',270-(10+[...w.w].length*17)-8,'ellipsis');
}
for(const c of D.chars){
 add('result character',c.c,c.en,'12px Pix',235,'ellipsis'); add('theatre ledge',c.c,c.en,'italic 13px Serif',240,'shrinks from 23px to 13px'); add('theatre card meaning',c.c,c.en,'600 11px Serif',234,'shrinks from 18px to 11px');
 const d=full(c.def); for(const line of wrap('Meaning: '+d+'.','12px Pix',246)) add('hall definition slip',c.c,line,'12px Pix',246,'wrap; old lines scroll');
 for(const s of c.teach) for(const line of wrap(s.t,'12px Pix',246)) add('hall teaching slip',c.c,line,'12px Pix',246,'wrap; old lines scroll; mixed Kai measured approximately');
 if(c.th?.what){const lines=wrap(c.th.what,'italic 15px Serif',234); lines.forEach(l=>add('theatre obstacle card',c.c,l,'italic 15px Serif',234,'wrap, first two lines'));add('theatre summon banner',c.c,c.th.what,'italic 11px Serif',280,'shrink to 11px');}
 if(c.th?.line){const l=c.th.line; for(const line of wrap('“'+l.en+'”','italic 19px Serif',280)) add('theatre English banner',c.c,line,'italic 19px Serif',280,'wrap'); const zh=[...l.zh]; add('theatre Chinese strip',c.c,l.zh,'23px Kai',360,'27 units per character, fixed width'); (rows['theatre strip geometry']??=[]).push({key:c.c,text:l.zh,width:zh.length*27+30,room:390,ratio:+((zh.length*27+30)/390).toFixed(2),handling:'fixed character cells'});}
}
for(const [k,v] of Object.entries(D.tags)) for(const s of [v.ask.replace('{who}','old woman'),v.q]) add('theatre question banner',k,s,'italic 19px Serif',290,'fixed 19px');
const duplicates=[];for(const st of D.stages){for(const [kind,keys,dict] of [['characters',[...st.chars],Object.fromEntries(D.chars.map(x=>[x.c,x.en]))],['words',st.words.map(w=>w.w),Object.fromEntries(D.words.map(x=>[x.w,x.en]))]]){let by={};for(const key of new Set(keys)){let s=dict[key];if(!s || s.trim().length===0 || [...s].length===1 && !['I'].includes(s)) duplicates.push(st.index+' '+kind+' '+key+': short or missing '+JSON.stringify(s));(by[s]??=[]).push(key)}for(const [s,ks] of Object.entries(by))if(ks.length>1)duplicates.push(st.index+' '+kind+' '+JSON.stringify(s)+': '+ks.join(' '));}}
for(const a of Object.values(rows))a.sort((a,b)=>b.ratio-a.ratio);
document.body.textContent=JSON.stringify({rows,duplicates});
})().catch(e=>document.body.textContent=JSON.stringify({error:String(e)}));`;
const dir = mkdtempSync(join(tmpdir(), 'hd-fit-'));
try {
 const html = join(dir,'index.html'); writeFileSync(html,`<!doctype html><meta charset="utf-8"><style>${css}</style><body>pending<script>${script}</script>`);
 const p = spawnSync('chromium',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',`--user-data-dir=${join(dir,'profile')}`,'--virtual-time-budget=10000','--dump-dom',`file://${html}`],{encoding:'utf8',maxBuffer:30_000_000,timeout:30000});
 const match = p.stdout?.match(/<body>(.*?)<\/body>/s); if(!match) throw Error(`Chromium did not return measurements: ${p.stderr?.slice(-1000)}`);
 const report=JSON.parse(match[1].replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>')); if(report.error)throw Error(report.error);
 console.log('HSK 1: '+chars.length+' characters, '+words.length+' words; 480px and 584px school sheets measured separately.');
 for(const [place, rows] of Object.entries(report.rows)){ console.log(`\n${place}: ${rows.filter(x=>x.ratio>1).length}/${rows.length} exceed width before ${rows[0]?.handling}`); for(const x of rows.slice(0,4))console.log(`  ${x.key}: ${x.width}/${x.room} (${x.ratio}×) ${x.text}`); }
 console.log('\nShort/missing and repeated glosses in a stage:'); console.log(report.duplicates.length ? report.duplicates.join('\n') : '  none');
} finally { rmSync(dir,{recursive:true,force:true}); }
