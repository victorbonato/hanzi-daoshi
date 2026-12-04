// Generate the same small set for each candidate, using the full-sprite cache.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
const root = new URL('..', import.meta.url).pathname;
const env = `${homedir()}/Projects/etude/etude/.env`;
const key = process.env.ELEVENLABS_API_KEY || (existsSync(env) && (readFileSync(env, 'utf8').match(/^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*(.+)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, ''));
if (!key) throw Error('ElevenLabs key unavailable');
const voices = [
  {id:'WuLq5z7nEcrhppO0ZQJw',name:'Martin Li',gender:'male',age:'middle_aged',accent:'standard',category:'high_quality',clones:40255,usage:55954587},
  {id:'MI36FIkp9wRP7cpWKPTl',name:'Evan Zhao',gender:'male',age:'young',accent:'beijing mandarin',category:'high_quality',clones:36145,usage:82968207},
  {id:'pTOe8BQRdydOEIgv0wFL',name:'LiuPing',gender:'male',age:'young',accent:'beijing mandarin',category:'professional',clones:11228,usage:19520709},
  {id:'ByhETIclHirOlWnWKhHc',name:'Shan Shan',gender:'female',age:'young',accent:'beijing mandarin',category:'professional',clones:25121,usage:101797922},
  {id:'5qr5FEpvZGzmVOPBS55W',name:'Zi Yue',gender:'female',age:'young',accent:'standard',category:'high_quality',clones:6029,usage:7732242},
  {id:'Iqi0ix5WGtiSXX9VDZB4',name:'Helen Sun',gender:'female',age:'middle_aged',accent:'standard',category:'professional',clones:6460,usage:14486046},
  {id:'4AfodMgwXps9oZFhHzoj',name:'Yun',gender:'female',age:'middle_aged',accent:'beijing mandarin',category:'high_quality',clones:2014,usage:7017745},
];
const words = Array.from('大了好分少看只的要还和都买卖妈马一是水人');
mkdirSync(root+'audio/raw',{recursive:true});
writeFileSync(root+'audio/candidates.json', JSON.stringify({model:'eleven_v4',words,voices},null,2)+'\n');
let made=0, cached=0;
for (const voice of voices) {
  for (const word of words) {
    const name=createHash('sha1').update(`${voice.id}|eleven_v4|${word}`).digest('hex').slice(0,16);
    const path=`${root}audio/raw/${name}.mp3`;
    if (existsSync(path)) {cached++;continue;}
    let res;
    for (let attempt=0;attempt<5;attempt++) {
      res=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice.id}?output_format=mp3_44100_64`,{method:'POST',headers:{'xi-api-key':key,'content-type':'application/json'},body:JSON.stringify({text:word,model_id:'eleven_v4',voice_settings:{stability:0.6,similarity_boost:0.8}})});
      if (res.status!==429 && res.status<500) break;
      await new Promise(r=>setTimeout(r,2000*(attempt+1)));
    }
    if (!res.ok) {console.error(`synthesis failed ${voice.name} ${word}: HTTP ${res.status}`);process.exit(1);}
    writeFileSync(path, Buffer.from(await res.arrayBuffer())); made++;
  }
  console.log(`${voice.name}: done (${made} new, ${cached} cached total)`);
}
