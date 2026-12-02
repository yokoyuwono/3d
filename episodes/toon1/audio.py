"""Sound for the 'Kamu jadi raja' style demo. Needs build/toon1_events.json. Usage: python3 episodes/toon1/audio.py"""
import json, os, sys
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from audiokit import Mix  # noqa: E402
EP = os.path.join(ROOT, 'episodes', 'toon1')
EV = json.load(open(os.path.join(ROOT, 'build', 'toon1_events.json')))
m = Mix(EV['duration'], seed=61)
C4, D4, E4, F4, G4, A4, B4, C5, D5, E5, G5 = 261.6, 293.7, 329.6, 349.2, 392, 440, 493.9, 523.3, 587.3, 659.3, 784
# playful royal march (pizzicato + oom-pah) until the money starts leaking
beat = 60 / 116
mel = [C5, E5, G5, E5, D5, F4 * 2, E5, C5, G4, C5, E5, D5, C5, G4, A4, B4]
for i, t0 in enumerate(np.arange(0.2, EV['leak'], beat / 2)):
    m.place(m.music, m.pluck(mel[i % 16], 0.3, 9), t0, 0.06)
    if i % 2 == 0: m.place(m.music, m.tone([65.4, 98][(i // 2) % 2], 0.25, 10), t0, 0.12)
# sneaky tiptoe bass while the coins leak
for i, t0 in enumerate(np.arange(EV['leak'], EV['sad'] - 0.1, beat / 2)):
    if i % 2 == 0: m.place(m.music, m.pluck([E4 / 2, G4 / 2, A4 / 2, B4 / 2][(i // 2) % 4], 0.25, 12), t0, 0.12)
    if i % 4 == 3: m.place(m.music, m.tone(1760, 0.08, 30), t0, 0.03)
# sad trombone, then a smug final sting
for j, (f, d) in enumerate([(311.1, 0.5), (293.7, 0.5), (277.2, 0.5), (261.6, 1.4)]):
    m.place(m.music, m.tone(lambda t, f=f: f * (1 - 0.02 * np.sin(t * 30) * (j == 3)), d, 2) * 0.7 + m.tone(lambda t, f=f: 2 * f, d, 3) * 0.2, EV['sad'] + 0.2 + j * 0.55, 0.12)
m.music += m.pad([130.8, 196, 261.6, 311.1], EV['question'] - 0.3, m.dur, 0.08, att=0.5, rel=1.5)
# sfx
m.place(m.sfx, m.tone(C5, 0.6, 5) + m.tone(E5, 0.6, 5) + m.tone(G5, 0.6, 4), 0.25, 0.12)            # fanfare
for t0 in np.arange(0.3, 3.5, 0.17): m.place(m.sfx, m.burst(2000, 9000, 0.03, 60), t0 + 0.05 * np.sin(t0 * 9), 0.05)   # confetti pops
m.place(m.sfx, m.tone(2400, 0.25, 14) + m.tone(3600, 0.25, 16), EV['crown'], 0.12)               # crown 'ting'
for k in range(14): m.place(m.sfx, m.tone(2600 + (k % 3) * 300, 0.12, 25), EV['coins'][0] + 0.3 + k * 0.28, 0.05)   # coins clinking
cheer = m.noise(400, 3500, -0.3) * (0.6 + 0.4 * np.abs(np.sin(2 * np.pi * 2.4 * m.T)))
m.sfx += cheer * 0.06 * (m.win(0.3, EV['coins'][0], 0.2, 0.5) + m.win(EV['coins'][1], EV['leak'], 0.2, 0.4))
for k in range(30): m.place(m.sfx, m.tone(2200 + (k % 4) * 250, 0.1, 30), EV['leak'] + k * 0.19, 0.035)       # coins sliding / dropping
ext = None
m.finish(os.path.join(EP, 'assets', 'timing.json'), os.path.join(EP, 'assets', 'voice'), os.path.join(EP, 'assets', 'soundtrack.wav'), external_music=ext, edit=None)
