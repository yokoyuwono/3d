"""Mouth-open envelope from the narration voice files, for lip-sync.
Usage: python3 tools/lipsync.py episodes/<ep>/assets  -> writes lips.json ({fps, segs: [{start, v: [0..1,...]}]})"""
import json, os, sys, wave
import numpy as np
d = sys.argv[1]; FPS = 30
T = json.load(open(os.path.join(d, 'timing.json')))
out = {'fps': FPS, 'segs': []}
for s in T:
    w = wave.open(os.path.join(d, 'voice', f"seg{s['id']}.wav"))
    sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    if w.getnchannels() > 1: x = x.reshape(-1, w.getnchannels()).mean(1)
    hop = sr // FPS
    rms = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2)) for i in range(0, len(x) - hop, hop)])
    v = np.clip((rms / (np.percentile(rms, 95) + 1e-6)) ** 0.7, 0, 1)
    v = np.convolve(v, [0.25, 0.5, 0.25], mode='same')
    out['segs'].append({'start': round(s['start'], 3), 'v': [round(float(a), 2) for a in v]})
json.dump(out, open(os.path.join(d, 'lips.json'), 'w'))
print('lips', sum(len(s['v']) for s in out['segs']), 'frames')
