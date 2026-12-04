// Summarize the sprite transcription and signal checks, retaining every item that needs review.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('..',import.meta.url).pathname;
const voices=JSON.parse(readFileSync(root+'audio/voices.json'));
const words=Object.keys(JSON.parse(readFileSync(root+'audio/out/voice.json'))).map(x=>x.slice(2));
const risky=new Set(Array.from('大了好分少看只的要还和都'));
const result={method:'Whisper/Scribe transcripts and pinyin are screening signals, not proof of the spoken tone. Review flagged clips by ear.',voices:{}};
for(const v of voices.cast){
 const path=`${root}audio/qa/${v.id}-sprite.json`;
 const q=existsSync(path)?JSON.parse(readFileSync(path)):{};
 const base=v.id==='WuLq5z7nEcrhppO0ZQJw'?'voice':`voice-${v.id}`;
 const revision=createHash('sha256').update(readFileSync(`${root}audio/out/${base}.m4a`)).update(readFileSync(`${root}audio/out/${base}.json`)).digest('hex');
 const issues=[];
 for(const w of words){const x=q[w];if(!x || x.sprite_sha256!==revision){issues.push({word:w,reasons:['not checked on current sprite']});continue;}
  const reasons=[];
  if(!x.pinyin_match)reasons.push(x.exact?'pinyin dictionary differs from course':'transcription or pinyin mismatch');
  if(x.clipped_samples)reasons.push('clipped samples');
  if(x.leading_silence>0.4||x.trailing_silence>0.4)reasons.push('long silence');
  if(x.duration>3||x.duration<0.08)reasons.push('unusual duration');
  if(Array.from(w).length===1)reasons.push(risky.has(w)?'polyphonic single: transcription cannot prove the reading':'single syllable: transcription cannot prove the tone');
  if(reasons.length)issues.push({word:w,reasons,transcript:x.text,expected_pinyin:x.expected_pinyin,transcript_pinyin:x.transcript_pinyin});
 }
 result.voices[v.id]={name:v.name,checked:words.filter(w=>q[w]?.sprite_sha256===revision).length,total:words.length,exact_matches:words.filter(w=>q[w]?.sprite_sha256===revision&&q[w]?.exact).length,pinyin_matches:words.filter(w=>q[w]?.sprite_sha256===revision&&q[w]?.pinyin_match).length,issues};
}
writeFileSync(root+'audio/qa/doubtful.json',JSON.stringify(result,null,2)+'\n');
for(const [id,x] of Object.entries(result.voices))console.log(`${x.name} (${id}): ${x.checked}/${x.total} checked, ${x.pinyin_matches} matches, ${x.issues.length} to review`);
