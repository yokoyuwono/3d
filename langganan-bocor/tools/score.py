"""Score for "Kasus #3: Langganan": sparse and cold (bowed vibraphone, glockenspiel, harp, a low pizzicato pulse), 96 BPM, D minor.
The pulse thickens as the yearly leak climbs; it stops for the verdict; one warm chord when the bill cools; a bell tag at the end.
Reads timeline.json + events.json → out/score.wav"""
import os, sys, json
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.environ.get('LIB', os.path.expanduser('~/lemo-opuscar')); sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, add
TL = json.load(open(os.path.join(HERE, 'timeline.json'))); EV = json.load(open(os.path.join(HERE, 'events.json')))['ev']
CUE = {e['name']: e['t'] for e in EV if e['type'] == 'cue'}; END = TL['end']; N = int((END + 3) * SR)
B = 60 / 96; E8 = B / 2; BAR = 4 * B; S.seed(7); mix = np.zeros((N, 2), np.float32)
def put(x, t, g=1., pan=0.):
    if 0 <= t < END + 2: add(mix, x.astype(np.float32), t, g, pan)
def note(i, p, t, v=.5, d=.4, pan=0., g=1.): put(S.note(i, p, d, vel=v), t, g, pan)
CH = [('Dm', ['D3', 'F3', 'A3', 'D4']), ('Bb', ['Bb2', 'D3', 'F3', 'Bb3']), ('Gm', ['G2', 'Bb2', 'D3', 'G3']), ('A', ['A2', 'C#3', 'E3', 'A3'])]
ROOT = {'Dm': 'D2', 'Bb': 'Bb1', 'Gm': 'G1', 'A': 'A1'}
SIL, WARM = CUE['silence'], CUE['warm']; TWIN = WARM - 1.0
grid = lambda a, b, s: [i * s for i in range(int(np.ceil(a / s - 1e-6)), int(np.floor(b / s)))]
chord = lambda t: CH[int(t // BAR) % 4]
LEAK0 = [e['t'] for e in EV if e['type'] == 'lock'][0]
for t in grid(0, END - 2.6, E8):
    if SIL <= t < TWIN: continue
    i = int(round(t / E8)); beat = (i // 2) % 4; on = i % 2 == 0; nm, tones = chord(t)
    dense = 0 if t < LEAK0 else 1
    if on and (beat in (0, 2) or dense): note('contrabass_pizz', ROOT[nm], t, .55, .5)
    if on and beat == 0: note('harp', tones[0].replace('2', '3').replace('3', '4', 1), t, .35, 1.2, -.3)
    if dense and not on and beat in (1, 3): note('harp', tones[2].replace('3', '4'), t, .28, .8, .3)
    if on and beat == 0 and t >= WARM: pass
# a bowed vibraphone pad per bar (cold); a glockenspiel glint on each lock-on
for t in grid(0, SIL - .1, BAR):
    for p in chord(t)[1][1:3]: note('vibraphone_bowed', p.replace('2', '3').replace('3', '4'), t, .35, BAR * .95, 0, .5)
for e in EV:
    if e['type'] == 'lock': note('glockenspiel', ['A5', 'C6', 'D6', 'F6', 'A6'][min(4, e.get('i', 0))], e['t'] + .3, .45, 1.0, .2)
    if e['type'] == 'flare': note('vibraphone', 'C#5', e['t'], .55, 1.5, 0); note('vibraphone', 'G4', e['t'], .45, 1.5, 0)
    if e['type'] == 'count': note('glockenspiel', 'D6', e['t'], .3, .6, -.2, .6)
# the warm chord when the bill cools (D major, the first warmth in the film), then the groove returns softer
for p in ['D3', 'F#3', 'A3', 'D4', 'F#4']: note('vibraphone', p, WARM, .45, 3.0, 0, .8)
note('harp', 'D4', WARM + .2, .4, 2.0, -.3); note('harp', 'F#4', WARM + .4, .4, 2.0, 0); note('harp', 'A4', WARM + .6, .4, 2.0, .3)
# end tag
for k, p in enumerate(['D5', 'F#5', 'A5', 'D6']): note('glockenspiel', p, END - 2.2 + k * .16, .4, 2.0, -.3 + .2 * k)
m = mix / (np.abs(mix).max() + 1e-9) * .9
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True); sf.write(os.path.join(HERE, 'out', 'score.wav'), m, SR); print('score ok', round(len(m) / SR, 1))
