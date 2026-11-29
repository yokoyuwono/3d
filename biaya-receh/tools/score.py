"""Score for "Kasus #4: Biaya Admin Receh": percussion is the spine (kick, clap, shaker, rim/claves, woodblock), 120 BPM, A minor → C major.
Marimba plucks and a round bass on top; every shot onset gets an accent; a riser into each year count; half a bar of silence before
the total slams; a lighter groove after it. Reads timeline.json + events.json → out/score.wav"""
import os, sys, json
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.environ.get('LIB', os.path.expanduser('~/lemo-opuscar')); sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, add, t_, env_exp, noise, bp, thump
TL = json.load(open(os.path.join(HERE, 'timeline.json'))); EV = json.load(open(os.path.join(HERE, 'events.json')))['ev']
CUE = {e['name']: e['t'] for e in EV if e['type'] == 'cue'}; END = TL['end']; N = int((END + 3) * SR)
B = .5; E8 = B / 2; BAR = 4 * B; S.seed(11); mix = np.zeros((N, 2), np.float32)
def put(x, t, g=1., pan=0.):
    if 0 <= t < END + 2: add(mix, np.asarray(x, np.float32), t, g, pan)
def note(i, p, t, v=.5, d=.4, pan=0., g=1.): put(S.note(i, p, d, vel=v), t, g, pan)
def hit(i, t, v=.5, pan=0., g=1., var=None): put(S.hit(i, var, vel=v), t, g, pan)
CH = [('Am', ['A3', 'C4', 'E4', 'A4']), ('F', ['F3', 'A3', 'C4', 'F4']), ('C', ['C4', 'E4', 'G4', 'C5']), ('G', ['G3', 'B3', 'D4', 'G4'])]
ROOT = {'Am': 'A1', 'F': 'F1', 'C': 'C2', 'G': 'G1'}
SIL, BACK, AFTER, OUT = CUE['silence'], CUE['back'], CUE['after'], CUE['outro']
grid = lambda a, b, s: [i * s for i in range(int(np.ceil(a / s - 1e-6)), int(np.floor(b / s)))]
chord = lambda t: CH[int(t // BAR) % 4]
PAT = [0, 2, 1, 3, 2, 1, 0, 2]
for t in grid(0, END - 2.2, E8):
    if SIL <= t < BACK: continue
    i = int(round(t / E8)); beat = (i // 2) % 4; on = i % 2 == 0; nm, tones = chord(t)
    lv = .7 if t < 3 else (1. if t < AFTER else .75)
    if on and beat in (0, 2): put(thump(.7 * lv, 58), t)
    if on and beat in (1, 3): hit('claps', t, .45 * lv, .1)
    hit('shaker', t, (.28 if on else .2) * lv, .35)
    if not on and beat == 3: hit('claves', t, .35 * lv, -.3)
    if on and t >= 3: note('electric_bass', ROOT[nm], t, .5 * lv, .32)
    if t >= 3 and (i % 8) in (0, 3, 5, 6): note('marimba', tones[PAT[i % 8]], t, .34 * lv, .35, -.2)
# accents on every shot onset; risers into each year count; the total lands alone
for e in EV:
    if e['type'] == 'wipe': hit('woodblock', e['t'], .55, 0); put(thump(.5, 80), e['t'])
    if e['type'] == 'riser': d = .3; tt = t_(d); put(bp(noise(d), 1500, 7000) * (tt / d) ** 2 * .3, e['t'])
    if e['type'] == 'land': [note('glockenspiel', p, e['t'], .45, 1.0, .2) for p in (['E5', 'A5'], ['G5', 'C6'], ['A5', 'E6'], ['C6', 'G6'])[e['n']]]
    if e['type'] == 'boom':
        put(thump(1.2, 50), e['t']); hit('crash', e['t'], .5, 0)
        for p in ['A2', 'E3', 'A3', 'C4']: note('piano', p, e['t'], .55, 2.0, 0)
for p in ['C4', 'E4', 'G4', 'C5']: note('vibraphone', p, END - 2.0, .45, 2.5, 0)
m = mix / (np.abs(mix).max() + 1e-9) * .9
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True); sf.write(os.path.join(HERE, 'out', 'score.wav'), m, SR); print('score ok', round(len(m) / SR, 1))
