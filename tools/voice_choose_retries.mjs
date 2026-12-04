// Keep an alternate take only when the recognizer accepts it and the signal is clean.
import { readFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root=new URL('..',import.meta.url).pathname, id=process.argv[2];
if(!id || !/^[A-Za-z0-9]+$/.test(id)) throw Error('Use: node tools/voice_choose_retries.mjs VOICE_ID');
const original=JSON.parse(readFileSync(`${root}audio/qa/${id}-sprite.json`));
const retry=JSON.parse(readFileSync(`${root}audio/qa/${id}-retry.json`));
const dir=`${root}audio/overrides/${id==='WuLq5z7nEcrhppO0ZQJw'?'':id}`;
mkdirSync(dir,{recursive:true}); let kept=0, existing=0;
for(const [word, take] of Object.entries(retry)){
 const old=original[word];
 const badOld=old && (!old.pinyin_match || old.clipped_samples || old.leading_silence>0.4 || old.trailing_silence>0.4 || old.duration>3 || old.duration<0.08);
 if(!badOld || !take.pinyin_match || take.clipped_samples || take.leading_silence>0.4 || take.trailing_silence>0.4 || take.duration>3 || take.duration<0.08)continue;
 if(['mp3','wav','m4a','ogg'].some(ext=>existsSync(`${dir}/${word}.${ext}`))){existing++;continue;}
 const source=`${root}.scratch/voice-retries/${id}/${createHash('sha1').update(word).digest('hex')}.mp3`;
 if(existsSync(source)){copyFileSync(source,`${dir}/${word}.mp3`);kept++;}
}
console.log(`${id}: ${kept} alternate takes kept, ${existing} existing overrides left alone`);
