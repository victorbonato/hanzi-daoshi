// Cache one alternate take for each sprite clip flagged by transcription or signal checks.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
const root = new URL('..', import.meta.url).pathname;
const id = process.argv[2];
if (!id || !/^[A-Za-z0-9]+$/.test(id)) throw Error('Use: node tools/voice_retry.mjs VOICE_ID');
const q=JSON.parse(readFileSync(`${root}audio/qa/${id}-sprite.json`));
const base=id==='WuLq5z7nEcrhppO0ZQJw'?'voice':`voice-${id}`;
const map=JSON.parse(readFileSync(`${root}audio/out/${base}.json`));
if(Object.keys(map).some(k=>!q[k.slice(2)]))throw Error('Complete the sprite QA before retrying');
const env=`${homedir()}/Projects/etude/etude/.env`;
const key=process.env.ELEVENLABS_API_KEY||(existsSync(env)&&(readFileSync(env,'utf8').match(/^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*(.+)$/m)||[])[1]?.trim().replace(/^["']|["']$/g,''));
if(!key)throw Error('ElevenLabs key unavailable');
const dir=`${root}.scratch/voice-retries/${id}`; mkdirSync(dir,{recursive:true});
const bad=Object.entries(q).filter(([w,x])=>(!x.pinyin_match&&!x.exact)||x.clipped_samples>0||x.leading_silence>0.4||x.trailing_silence>0.4||x.duration>3||x.duration<0.08).map(([w])=>w);
let made=0,cached=0;
for(const word of bad){
 const p=`${dir}/${createHash('sha1').update(word).digest('hex')}.mp3`;
 if(existsSync(p)){cached++;continue;}
 let r;
 for(let n=0;n<5;n++){
  r=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_64`,{method:'POST',headers:{'xi-api-key':key,'content-type':'application/json'},body:JSON.stringify({text:word,model_id:'eleven_v4',seed:107,voice_settings:{stability:0.6,similarity_boost:0.8}})});
  if(r.status!==429&&r.status<500)break;
  await new Promise(resolve=>setTimeout(resolve,(n+1)*2000));
 }
 if(!r.ok)throw Error(`${word}: ElevenLabs HTTP ${r.status}`);
 writeFileSync(p,Buffer.from(await r.arrayBuffer()));made++;
}
console.log(`${id}: ${bad.length} flagged, ${made} alternate takes, ${cached} cached`);
