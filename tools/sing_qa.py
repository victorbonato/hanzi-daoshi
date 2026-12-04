#!/usr/bin/env python3
"""Measure line takes and choose the recordings for theatre sprites.

TMPDIR=<scratch> UV_CACHE_DIR=$TMPDIR/uv HF_HOME=$TMPDIR/hf WHISPER_MODEL=<model-snapshot> \
  uv run --no-project --with 'av<16' --with faster-whisper --with pypinyin --with numpy \
  --with librosa --with opencc-python-reimplemented python tools/sing_qa.py [--watch] [--final]
"""
import argparse
import concurrent.futures
import difflib
import json
import os
import re
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if not os.environ.get('TMPDIR'): raise SystemExit('Set TMPDIR to the singing scratch directory')
DIR = Path(os.environ['TMPDIR']) / 'recordings'
RAW = DIR / 'raw'
CACHE = DIR / 'measurements.json'
parser = argparse.ArgumentParser()
parser.add_argument('--watch', action='store_true', help='process takes as they are recorded')
parser.add_argument('--final', action='store_true', help='select after retries and write the shipped QA report')
parser.add_argument('--workers', type=int, default=3)
args = parser.parse_args()


def init_worker():
    global np, librosa, whisper, convert, lazy_pinyin, Style
    import numpy as np
    import librosa
    from faster_whisper import WhisperModel
    from opencc import OpenCC
    from pypinyin import lazy_pinyin, Style
    import faster_whisper.transcribe as fw
    pad = fw.pad_or_trim
    fw.pad_or_trim = lambda a, *a2, **kw: pad(a, length=1000)
    whisper = WhisperModel(os.environ.get('WHISPER_MODEL', 'medium'), device='cpu', compute_type='int8', cpu_threads=3)
    convert = OpenCC('t2s')


def normalize(text):
    def number(match):
        value = match.group()
        digits = '零一二三四五六七八九'
        if len(value) > 4 or (len(value) > 1 and value[0] == '0'):
            return ''.join(digits[int(c)] for c in value)
        n = int(value)
        if n == 0: return '零'
        out, zero = '', False
        for unit, label in ((1000, '千'), (100, '百'), (10, '十'), (1, '')):
            digit, n = divmod(n, unit)
            if digit:
                if zero: out += '零'; zero = False
                out += digits[digit] + label
            elif out and n:
                zero = True
        return out[1:] if out.startswith('一十') else out
    return ''.join(re.findall(r'[\u3400-\u9fff]', re.sub(r'\d+', number, convert.convert(text))))


def compare(expected, transcript, target):
    actual, wanted = normalize(transcript), normalize(expected)
    want_py = lazy_pinyin(wanted, style=Style.TONE3, neutral_tone_with_five=True)
    got_py = lazy_pinyin(actual, style=Style.TONE3, neutral_tone_with_five=True)
    matcher = difflib.SequenceMatcher(a=want_py, b=got_py, autojunk=False)
    ops = matcher.get_opcodes()
    insertions = sum(j2-j1 for tag, i1, i2, j1, j2 in ops if tag == 'insert')
    deletions = sum(i2-i1 for tag, i1, i2, j1, j2 in ops if tag == 'delete')
    replaced = any(tag == 'replace' for tag, *_ in ops)
    added = ''.join(actual[j1:j2] for tag, i1, i2, j1, j2 in ops if tag == 'insert')
    spoken_tag = bool(re.search(r'[A-Za-z]', transcript)) or any(c in added for c in '唱歌演')
    index = wanted.index(target)
    target_ok = any(tag == 'equal' and i1 <= index < i2 and actual[j1 + index - i1] == target for tag, i1, i2, j1, j2 in ops)
    return {'normalized': actual, 'expected_pinyin': want_py, 'heard_pinyin': got_py,
            'target_ok': target_ok, 'insertions': insertions, 'deletions': deletions,
            'replaced': replaced, 'tag_or_latin': spoken_tag,
            'text_pass': target_ok and insertions + deletions <= 1 and not replaced and not spoken_tag}


def measure(job, prior_measure=None):
    path = RAW / job['file']
    samples = np.frombuffer(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-']), dtype='<f4')
    if not len(samples): raise ValueError('empty audio')
    sr, hop = 16000, 256
    trimmed, bounds = librosa.effects.trim(samples, top_db=42, frame_length=1024, hop_length=hop)
    if len(trimmed) < 1024: trimmed = samples
    f0, voiced, probability = librosa.pyin(trimmed, fmin=65, fmax=800, sr=sr, frame_length=1024, hop_length=hop, fill_na=np.nan)
    valid = voiced & np.isfinite(f0) & (probability >= 0.01)
    semitones = np.full(len(f0), np.nan)
    semitones[valid] = 12 * np.log2(f0[valid] / 65)
    previous = None
    for i in range(len(semitones)):
        if not valid[i]: previous = None; continue
        if previous is not None:
            diff = semitones[i] - previous
            if 10 <= abs(diff) <= 14: semitones[i] -= 12 * round(diff / 12)
        previous = semitones[i]
    longest, run, center = 0, 0, 0.0
    for value in semitones:
        if not np.isfinite(value): run = 0; continue
        if run and abs(value - center) <= .7:
            run += 1; center += (value - center) / run
        else: run, center = 1, value
        longest = max(longest, run)
    lag = max(1, round(.1 * sr / hop))
    changes = [abs(semitones[i] - semitones[i-lag]) for i in range(lag, len(f0)) if np.all(valid[i-lag:i+1])]
    valid_pitch = semitones[np.isfinite(semitones)]
    if prior_measure:
        transcript = prior_measure['transcript']
    else:
        segments, _ = whisper.transcribe(str(path), language='zh', beam_size=5, condition_on_previous_text=False, vad_filter=False,
                                         chunk_length=10, temperature=0, max_new_tokens=64, without_timestamps=True, no_speech_threshold=None)
        transcript = ''.join(x.text for x in segments)
    match = compare(job['zh'], transcript, job['c'])
    duration = len(trimmed) / sr
    clipped_fraction = float(np.mean(np.abs(samples) >= .999))
    edge_rms = max(float(np.sqrt(np.mean(samples[:320] ** 2))), float(np.sqrt(np.mean(samples[-320:] ** 2))))
    result = {'metric_version': 2, 'comparison_version': 2, 'transcript': transcript, **match, 'duration_s': round(duration, 3),
              'voiced_share': round(float(np.mean(valid)), 3),
              'mean_voiced_probability': round(float(np.mean(probability[valid])), 3) if np.any(valid) else 0,
              'steady_s': round(longest * hop / sr, 3),
              'pitch_change_100ms': round(float(np.median(changes)), 3) if changes else None,
              'pitch_range_semitones': round(float(np.percentile(valid_pitch, 95)-np.percentile(valid_pitch, 5)), 3) if len(valid_pitch) >= 4 else None,
              'clipped_fraction': round(clipped_fraction, 5),
              'edge_rms': round(edge_rms, 5),
              'audio_pass': bool(duration >= .25 and duration <= 7 and clipped_fraction < .01 and edge_rms < .04 and np.mean(valid) >= .08)}
    result['pass'] = result['text_pass'] and result['audio_pass']
    return job['file'], result


def save(path, obj):
    tmp = path.with_suffix(path.suffix + '.part')
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n')
    tmp.replace(path)


def main():
    global convert, lazy_pinyin, Style
    from opencc import OpenCC
    from pypinyin import lazy_pinyin, Style
    convert = OpenCC('t2s')
    DIR.mkdir(parents=True, exist_ok=True)
    data = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    jobs_by_file = {j['file']: j for j in json.loads((DIR/'manifest.json').read_text())}
    for key, value in data.items():
        if value.get('comparison_version') != 2 and key in jobs_by_file:
            job = jobs_by_file[key]
            value.update(compare(job['zh'], value['transcript'], job['c']))
            value['pass'] = value['text_pass'] and value['audio_pass']
            value['comparison_version'] = 2
    if data: save(CACHE, data)
    processed = {key for key, value in data.items() if value.get('metric_version') == 2}
    pending = {}
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers, initializer=init_worker) as pool:
        while True:
            jobs = json.loads((DIR/'manifest.json').read_text())
            available = [j for j in jobs if j['file'] not in processed and (RAW/j['file']).exists()]
            for job in available[:max(0, args.workers * 2 - len(pending))]:
                pending[pool.submit(measure, job, data.get(job['file']))] = job
                processed.add(job['file'])
            if pending:
                done, _ = concurrent.futures.wait(pending, timeout=2, return_when=concurrent.futures.FIRST_COMPLETED)
                for future in done:
                    job = pending.pop(future)
                    try:
                        key, result = future.result(); data[key] = result
                        if len(data) % 10 == 0: print(f'{len(data)} takes measured', flush=True)
                        save(CACHE, data)
                    except Exception as err:
                        print(f"FAILED {job['c']} {job['file']}: {err}", flush=True)
                        raise
                continue
            missing = [j for j in jobs if j['file'] not in data or data[j['file']].get('metric_version') != 2]
            if not args.watch or not missing: break
            time.sleep(3)
    missing = [j for j in jobs if j['file'] not in data or data[j['file']].get('metric_version') != 2]
    if missing: raise SystemExit(f'{len(missing)} recordings are missing; resume generation first')
    groups = {}
    for j in jobs: groups.setdefault((j['c'], j['voice']), []).append(j)
    retry, choices = [], []
    for (c, voice), group in sorted(groups.items()):
        baseline = next((j for j in group if j['take'] == 'spoken'), None)
        if baseline is None: raise SystemExit(f'Missing spoken baseline: {c} {voice}')
        base = data[baseline['file']]['duration_s']
        takes = []
        for job in group:
            if str(job['take']).startswith('spoken'): continue
            m = data[job['file']]
            ratio = m['duration_s'] / base if base else 0
            score = m['steady_s'] + min(ratio, 2.5) * .25 + m['voiced_share'] * .2
            takes.append({'file': job['file'], 'take': job['take'], 'duration_ratio': round(ratio, 3), 'score': round(score, 3), **m})
        passing = [t for t in takes if t['pass']]
        if not passing and len(takes) < 5: retry.append({'c': c, 'voice': voice, 'needs_spoken': not data[baseline['file']]['pass']})
        chosen = max(passing, key=lambda t: (t['duration_ratio'] >= 1.25, t['score'])) if passing else None
        spoken_takes = [j for j in group if str(j['take']).startswith('spoken')]
        spoken_pick = max(spoken_takes, key=lambda j: (data[j['file']]['pass'], data[j['file']]['audio_pass'], data[j['file']]['text_pass'], data[j['file']]['voiced_share']))
        choices.append({'c': c, 'zh': baseline['zh'], 'voice': voice, 'kind': 'sung' if chosen else 'spoken',
                        'file': chosen['file'] if chosen else spoken_pick['file'],
                        'warning': None if chosen or data[spoken_pick['file']]['pass'] else 'spoken fallback did not pass automated checks',
                        'score': chosen['score'] if chosen else None, 'baseline': {'file': baseline['file'], **data[baseline['file']]},
                        'spoken_takes': [{'file': j['file'], 'take': j['take'], **data[j['file']]} for j in spoken_takes], 'takes': takes})
    save(DIR/'retry.json', retry)
    save(DIR/'choices.json', choices)
    print(f'{len(choices)} choices, {len(retry)} need two more takes', flush=True)
    if args.final:
        if retry: raise SystemExit('Retry takes are still missing')
        out = ROOT/'audio/qa/sing.json'; out.parent.mkdir(parents=True, exist_ok=True)
        save(out, {'method': {'asr': 'faster-whisper medium, Chinese, beam 5; OpenCC t2s, spoken numerals normalized and tone-marked pinyin',
                              'pitch': 'librosa pyin 65–800 Hz, 1024-sample frames, 256-sample hop, Viterbi voiced frames with probability >= 0.01; adjacent octave jumps folded',
                              'selection': 'matching target and pinyin, at most one insertion or deletion, no substitutions or Latin text; valid audio; prefer duration ratio >= 1.25 then steady note, duration and voiced share'},
                   'choices': choices})

if __name__ == '__main__': main()
