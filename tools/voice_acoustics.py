#!/usr/bin/env python3
"""Measure candidate pitch and clip boundaries; this is not a perceptual voice-quality score."""
import hashlib, json
from pathlib import Path
import numpy as np
from faster_whisper.audio import decode_audio
root=Path(__file__).resolve().parent.parent
c=json.loads((root/'audio/candidates.json').read_text())
report={}
for voice in c['voices']:
    pitches=[]; clips=[]
    for word in c['words']:
        h=hashlib.sha1(f"{voice['id']}|eleven_v4|{word}".encode()).hexdigest()[:16]
        p=root/'audio/raw'/f'{h}.mp3'
        if not p.exists(): continue
        a=decode_audio(str(p),sampling_rate=8000)
        indices=np.flatnonzero(np.abs(a)>10**(-45/20))
        peak=float(np.max(np.abs(a))) if len(a) else 0
        lead=indices[0]/8000 if len(indices) else len(a)/8000
        trail=(len(a)-indices[-1]-1)/8000 if len(indices) else len(a)/8000
        clips.append({'word':word,'duration':round(len(a)/8000,2),'leading_silence':round(float(lead),2),'trailing_silence':round(float(trail),2),'peak':round(peak,3),'clipped_samples':int(np.sum(np.abs(a)>=0.999))})
        for start in range(0,max(0,len(a)-320),160):
            frame=a[start:start+320].astype(float); frame-=frame.mean()
            if np.sqrt(np.mean(frame*frame))<0.025: continue
            frame*=np.hanning(len(frame)); corr=np.correlate(frame,frame,mode='full')[319:]
            if corr[0]<=0: continue
            lo,hi=20,133
            maxima=[i for i in range(lo,hi) if corr[i]>corr[i-1] and corr[i]>=corr[i+1]]
            if not maxima: continue
            lag=max(maxima,key=lambda i:corr[i])
            if corr[lag]/corr[0]>.35: pitches.append(8000/lag)
    report[voice['id']]={'name':voice['name'],'pitch_hz_median':round(float(np.median(pitches)),1) if pitches else None,'voiced_frames':len(pitches),'clips':clips}
    print(voice['name'],report[voice['id']]['pitch_hz_median'],'Hz',flush=True)
(root/'audio/candidate-acoustics.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
