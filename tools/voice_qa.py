#!/usr/bin/env python3
"""Transcribe cached voice clips with Scribe when available, else local faster-whisper.

UV_CACHE_DIR=$PWD/.scratch/uv HF_HOME=$PWD/.scratch/hf uv run --no-project --with 'av<16' --with faster-whisper --with pypinyin python tools/voice_qa.py --candidates
"""
import argparse, hashlib, json, mimetypes, os, re, subprocess, sys, urllib.request, urllib.error
from pathlib import Path
from pypinyin import lazy_pinyin, Style
from pypinyin.contrib.tone_convert import to_tone3

ROOT = Path(__file__).resolve().parent.parent
DEFAULT = 'WuLq5z7nEcrhppO0ZQJw'
MODEL = 'eleven_v4'
parser = argparse.ArgumentParser()
parser.add_argument('--candidates', action='store_true')
parser.add_argument('--solo', action='store_true', help='check three default-voice character takes with local Whisper')
parser.add_argument('--shard', help='solo shard as index/count')
parser.add_argument('--voice', action='append')
parser.add_argument('--model', default='medium')
parser.add_argument('--sprite', action='store_true', help='transcribe the slices in the packed sprite')
parser.add_argument('--retry', action='store_true', help='transcribe alternate takes for flagged sprite clips')
args = parser.parse_args()
candidates = json.loads((ROOT/'audio/candidates.json').read_text())
voices = (args.voice or [v['id'] for v in candidates['voices']]) if args.candidates else args.voice
if args.solo: voices = [DEFAULT]
if not voices: parser.error('use --candidates, --solo or --voice ID')
stages = json.loads((ROOT/'data/stages.json').read_text())[:31]
entries = {w['w']: w for stage in stages for w in stage['words']}
fixes = json.loads((ROOT/'data/fixes.json').read_text()).get('words', {})
words = candidates['words'] if args.candidates else sorted(entries)
out = ROOT/'audio/qa'; out.mkdir(exist_ok=True)
key = os.environ.get('ELEVENLABS_API_KEY')
if not key:
    p = Path.home()/'Projects/etude/etude/.env'
    if p.exists():
        m = re.search(r'^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*(.+)$', p.read_text(), re.M)
        if m: key = m.group(1).strip().strip('\"\'')
scribe_available = bool(key)
model = None

def scribe(path):
    boundary = 'hd_voice_qa_boundary'
    data = path.read_bytes()
    mime=mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="model_id"\r\n\r\nscribe_v1\r\n--{boundary}\r\nContent-Disposition: form-data; name="language_code"\r\n\r\nzho\r\n--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="clip{path.suffix}"\r\nContent-Type: {mime}\r\n\r\n').encode()+data+f'\r\n--{boundary}--\r\n'.encode()
    req = urllib.request.Request('https://api.elevenlabs.io/v1/speech-to-text', data=body, headers={'xi-api-key':key,'Content-Type':f'multipart/form-data; boundary={boundary}'})
    with urllib.request.urlopen(req, timeout=60) as res: return json.load(res)['text']

def transcribe(path):
    global model, scribe_available
    if scribe_available:
        try: return scribe(path), 'scribe_v1'
        except urllib.error.HTTPError as e:
            if e.code not in (401,403,429): raise
            scribe_available = False
            print('Scribe unavailable; using local Whisper', flush=True)
    if model is None:
        from faster_whisper import WhisperModel
        import faster_whisper.transcribe as whisper_module
        pad = whisper_module.pad_or_trim
        # The clips are short; the encoder accepts a shorter feature window.
        whisper_module.pad_or_trim = lambda array, *a, **kw: pad(array, length=500)
        model = WhisperModel(args.model, device='cpu', compute_type='int8', cpu_threads=int(os.environ.get('WHISPER_THREADS', '6')))
    segs, _ = model.transcribe(str(path), language='zh', beam_size=5, initial_prompt=None, condition_on_previous_text=False, vad_filter=False, chunk_length=5, temperature=0.0, max_new_tokens=24, without_timestamps=True, no_speech_threshold=None)
    return ''.join(x.text for x in segs), 'whisper-'+args.model+'-5s-notimestamps'

def numeric(text):
    return [x if re.search(r'[1-5]$', x) else x+'5' for x in lazy_pinyin(text, style=Style.TONE3, neutral_tone_with_five=True)]

def expected(w):
    entry = {**entries.get(w, {}), **fixes.get(w, {})}
    if entry.get('syl'):
        return [(t if re.search(r'[1-5]$', t) else t+'5') for t in map(to_tone3, entry['syl'])]
    return numeric(w)

def spoken(word, tones):
    said=tones.copy()
    chars=list(word)
    if len(chars) != len(said): return said
    for i in range(len(chars)-1):
        if chars[i]=='不' and said[i]=='bu4' and said[i+1].endswith('4'): said[i]='bu2'
        if chars[i]=='一' and said[i]=='yi1': said[i]='yi2' if said[i+1].endswith(('4','5')) else 'yi4'
    for i in range(len(chars)-2,-1,-1):
        if tones[i].endswith('3') and tones[i+1].endswith('3'): said[i]=said[i][:-1]+'2'
    return said

def path_for(voice, word):
    if voice == DEFAULT:
        for ext in ('mp3','wav','m4a','ogg'):
            p = ROOT/'audio/overrides'/f'{word}.{ext}'
            if p.exists(): return p
    else:
        for ext in ('mp3','wav','m4a','ogg'):
            p = ROOT/'audio/overrides'/voice/f'{word}.{ext}'
            if p.exists(): return p
    h=hashlib.sha1(f'{voice}|{MODEL}|{word}'.encode()).hexdigest()[:16]
    return ROOT/'audio/raw'/f'{h}.mp3'

if args.solo:
    scribe_available = False
    hanzi = {h['c']: h for h in json.loads((ROOT/'data/hanzi.json').read_text())}
    char_fixes = json.loads((ROOT/'data/fixes.json').read_text()).get('chars', {})
    chars = sorted({c for stage in stages for c in stage['chars']} - set(entries))
    result_path = out/'solo.json'
    results = json.loads(result_path.read_text()) if result_path.exists() else {}
    if args.shard:
        index, count = map(int, args.shard.split('/'))
        if not 0 <= index < count: parser.error('invalid shard')
        chars = chars[index::count]
        result_path = Path(os.environ['TMPDIR'])/f'solo-shard-{index}.json'
        if result_path.exists(): results.update(json.loads(result_path.read_text()))
    for i, c in enumerate(chars, 1):
        exp = to_tone3((char_fixes.get(c, {}).get('p') or hanzi[c]['p'])[0])
        if not re.search(r'[1-5]$', exp): exp += '5'
        row = results.setdefault(c, {'expected_pinyin': exp, 'takes': {}})
        for take in range(1, 5 if c in "便兴得漂" else 4):
            path = ROOT/'audio/raw/solo'/f"{hashlib.sha1(f'{DEFAULT}|{MODEL}|{c}|{take}'.encode()).hexdigest()[:16]}.mp3"
            if not path.exists(): raise FileNotFoundError(f'{path}: record solo takes first with tools/tts.mjs')
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if row['takes'].get(str(take), {}).get('sha256') == digest: continue
            transcript, engine = transcribe(path)
            clean = ''.join(re.findall(r'[\u3400-\u9fff]', transcript))
            got = numeric(clean)
            row['takes'][str(take)] = {'text': transcript, 'transcript_pinyin': got, 'pinyin_match': got == [exp], 'engine': engine, 'sha256': digest}
            row['pick'] = next((int(k) for k, v in row['takes'].items() if v['pinyin_match']), 1)
            result_path.write_text(json.dumps(results, ensure_ascii=False, indent=2)+'\n')
        print(f'{i}/{len(chars)} {c}: pick {row["pick"]} {"ok" if row["takes"][str(row["pick"])]["pinyin_match"] else "review"}', flush=True)
    if args.shard: sys.exit(0)
    doubtful_path = out/'doubtful.json'
    doubtful = json.loads(doubtful_path.read_text()) if doubtful_path.exists() else {}
    doubtful['solo'] = {'method': 'Local Whisper and pinyin are screening signals; review unmatched clips by ear.', 'checked': len(results), 'issues': [{'char': c, 'expected_pinyin': r['expected_pinyin'], 'pick': r['pick'], 'takes': r['takes']} for c, r in results.items() if not r['takes'][str(r['pick'])]['pinyin_match']]}
    doubtful_path.write_text(json.dumps(doubtful, ensure_ascii=False, indent=2)+'\n')
    sys.exit(0)

for voice in voices:
    result_path=out/f'{voice}{"-retry" if args.retry else "-sprite" if args.sprite else ""}.json'
    results=json.loads(result_path.read_text()) if result_path.exists() else {}
    base='voice' if voice==DEFAULT else 'voice-'+voice
    sprite=ROOT/'audio/out'/f'{base}.m4a'
    sprite_map=json.loads((ROOT/'audio/out'/f'{base}.json').read_text()) if args.sprite else {}
    sprite_sha=hashlib.sha256(sprite.read_bytes()+(ROOT/'audio/out'/f'{base}.json').read_bytes()).hexdigest() if args.sprite else None
    parts=ROOT/'.scratch'/'voice-qa-parts'/voice
    if args.sprite: parts.mkdir(parents=True,exist_ok=True)
    for i, word in enumerate(words, 1):
        path=path_for(voice,word)
        if args.retry: path=ROOT/'.scratch'/'voice-retries'/voice/f'{hashlib.sha1(word.encode()).hexdigest()}.mp3'
        if args.sprite:
            loc=sprite_map.get('w:'+word)
            if not loc: print(f'{voice} sprite missing {word}', flush=True); continue
            path=parts/f'{hashlib.sha1(word.encode()).hexdigest()}.wav'
            subprocess.run(['ffmpeg','-y','-loglevel','error','-ss',str(loc[0]),'-i',str(sprite),'-t',str(loc[1]),'-ac','1','-ar','16000',str(path)],check=True)
        if not path.exists():
            if not args.retry: print(f'{voice} missing {word}', flush=True)
            continue
        digest=hashlib.sha256(path.read_bytes()).hexdigest()
        prev=results.get(word)
        cached_engine = prev and (prev.get('engine') == 'scribe_v1' or (not scribe_available and prev.get('engine') == 'whisper-'+args.model+'-5s-notimestamps'))
        if prev and prev.get('sha256') == digest and 'peak' in prev and cached_engine:
            exp=expected(word); said=spoken(word,exp)
            prev.update(expected_pinyin=exp, spoken_pinyin=said, pinyin_match=prev['transcript_pinyin'] in (exp,said))
            if args.sprite: prev['sprite_sha256']=sprite_sha
            result_path.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
            continue
        text, engine=transcribe(path)
        clean=''.join(re.findall(r'[\u3400-\u9fff]',text))
        exp=expected(word); said=spoken(word,exp); got=numeric(clean)
        from faster_whisper.audio import decode_audio
        import numpy as np
        pcm=decode_audio(str(path), sampling_rate=16000)
        audible=np.flatnonzero(np.abs(pcm)>10**(-45/20))
        duration=len(pcm)/16000
        lead=float(audible[0]/16000) if len(audible) else duration
        trail=float((len(pcm)-audible[-1]-1)/16000) if len(audible) else duration
        peak=float(np.max(np.abs(pcm))) if len(pcm) else 0
        results[word]={'text':text,'expected_pinyin':exp,'spoken_pinyin':said,'transcript_pinyin':got,'exact':clean==word,'pinyin_match':got in (exp,said),'engine':engine,'duration':round(duration,3),'leading_silence':round(lead,3),'trailing_silence':round(trail,3),'peak':round(peak,5),'clipped_samples':int(np.count_nonzero(np.abs(pcm)>=0.999)),'sha256':digest}
        if args.sprite: results[word]['sprite_sha256']=sprite_sha
        result_path.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
        print(f'{voice} {i}/{len(words)} {word}: {clean} {"ok" if got in (exp,said) else "review"}',flush=True)
    subset=[results[w] for w in words if w in results]
    print(f'{voice}: {sum(x["pinyin_match"] for x in subset)}/{len(subset)} pinyin matches', flush=True)
