"""Fallback when the content alignment is unavailable: cut the whole take at pauses, transcribe each pause-to-pause piece with
gemini-3.5-transcribe, then assign pieces to narration lines in order by matching words (numbers normalised), and cut there.
Usage: python3 tools/fixcuts.py   (writes voice/lines/*.wav and prints the cut times)"""
import os, sys, json, base64, io, re, time, urllib.request, subprocess
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L = json.load(open(os.path.join(HERE, 'voice', 'narration.json')))
x, sr = sf.read(os.path.join(HERE, 'voice', 'full_take.wav'), dtype='float32')
env = np.convolve(np.abs(x), np.ones(480) / 480, 'same'); q = 20 * np.log10(np.maximum(env, 1e-6)) < -40
gaps = []; i = 0
while i < len(q):
    if q[i]:
        j = i
        while j < len(q) and q[j]: j += 1
        if (j - i) / sr >= .22: gaps.append((i + j) / 2 / sr)
        i = j
    else: i += 1
edges = [0] + gaps + [len(x) / sr]
def tr(a, b):
    buf = io.BytesIO(); sf.write(buf, x[int(a * sr):int(b * sr)], sr, format='WAV', subtype='PCM_16')
    body = {"contents": [{"parts": [{"inline_data": {"mime_type": "audio/wav", "data": base64.b64encode(buf.getvalue()).decode()}}, {"text": "Transcribe this Indonesian audio verbatim. Write all numbers as words. Output only the words."}]}]}
    for k in range(6):
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent", json.dumps(body).encode(), {"Content-Type": "application/json"}), timeout=90))
            return r['candidates'][0]['content']['parts'][0]['text'].strip()
        except Exception as e: time.sleep(10 + 10 * k)
    return ''
norm = lambda s: re.findall(r"[a-z]+", s.lower().replace('-', ' '))
pieces = []
for a, b in zip(edges, edges[1:]):
    if b - a < .15: continue
    pieces.append((a, b, norm(tr(a, b)))); print(f"{a:6.2f}-{b:6.2f} {' '.join(pieces[-1][2])}", flush=True); time.sleep(4)
# DP: assign consecutive pieces to lines maximising word overlap with each line's text
T = [norm(l['text']) for l in L]; n, m = len(T), len(pieces)
def score(k, a, b):
    w = [z for p in pieces[a:b] for z in p[2]]; tw = T[k]
    common = sum(min(w.count(z), tw.count(z)) for z in set(tw))
    return 2 * common - len(w) - len(tw)
INF = -1e9; D = [[INF] * (m + 1) for _ in range(n + 1)]; BK = [[0] * (m + 1) for _ in range(n + 1)]; D[0][0] = 0
for k in range(1, n + 1):
    for b in range(1, m + 1):
        for a in range(k - 1, b):
            if D[k - 1][a] == INF: continue
            v = D[k - 1][a] + score(k - 1, a, b)
            if v > D[k][b]: D[k][b], BK[k][b] = v, a
cuts = []; b = m
for k in range(n, 0, -1): a = BK[k][b]; cuts.append(a); b = a
cuts = sorted(cuts)[1:]
times = [round(pieces[c][0], 3) for c in cuts]
print('cuts', times)
subprocess.run([sys.executable, os.path.join(HERE, 'tools', 'cut_at.py'), os.path.join(HERE, 'voice', 'full_take.wav')] + [str(t) for t in times], env={**os.environ, 'VERIFY': 'none'})
