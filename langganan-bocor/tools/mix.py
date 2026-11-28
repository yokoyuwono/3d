"""Voice + score + thermal-camera foley (fan hum, scan sweeps, lock-on beeps, isotherm alarm, shutter, clicks) → out/mix.wav"""
import os, sys, json
import numpy as np, soundfile as sf, soxr
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.environ.get('LIB', os.path.expanduser('~/lemo-opuscar')); sys.path.insert(0, LIB)
from core.audio.sfx import SR, t_, env_exp, bp, lp, hp, noise, brown, click, clack, whoosh, thump, ding, pop, compress, limit, add
TL = json.load(open(os.path.join(HERE, 'timeline.json'))); EV = json.load(open(os.path.join(HERE, 'events.json')))['ev']
END = TL['end']; N = int((END + .2) * SR)
voice = np.zeros((N, 2), np.float32); fx = np.zeros((N, 2), np.float32); amb = np.zeros((N, 2), np.float32)
for v in TL['voice']:
    x, sr = sf.read(os.path.join(HERE, 'voice', 'trim', v['id'] + '.wav'), dtype='float32')
    x = hp(soxr.resample(x, sr, SR), 90); x = compress(x / (np.abs(x).max() + 1e-9) * .9, thr=.22, ratio=3.2)
    add(voice, x.astype(np.float32), v['t0'], .95, 0)
vr = np.sqrt(np.convolve(voice[:, 0] ** 2, np.ones(2400) / 2400, 'same')); vr /= vr.max() + 1e-9
rng = np.random.default_rng(4)
def tone(f, d, tau, v): return np.sin(2 * np.pi * f * t_(d)) * env_exp(d, tau) * v
def layer(*xs):
    n = max(len(x) for x in xs); o = np.zeros(n)
    for x in xs: o[:len(x)] += x
    return o
def stampfx(big):
    d = 1.0 if big else .5; tt = t_(d); f = (90 if big else 140) * np.exp(-tt / .25) + 35
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(d, .22 if big else .1)
    x = layer(boom * (1.2 if big else .8), clack(.7, .9), bp(noise(.06), 1500, 6000) * env_exp(.06, .01) * .6)
    if big: x = layer(x, bp(noise(.8), 300, 4000) * env_exp(.8, .2) * rng.random(int(round(.8 * SR))) * .5)
    return x
def printer(n=10):
    o = np.zeros(int(n * .045 * SR) + 2400)
    for k in range(n): c = bp(noise(.02), 2500, 7000) * env_exp(.02, .004) * (.5 + .5 * rng.random()); i = int(k * .045 * SR); o[i:i + len(c)] += c
    return o
def beep(f, d=.09, v=.12): return tone(f, d, d * .6, v) + tone(f * 2, d, d * .3, v * .25)
def ticks(n=6, gap=.03, f=3200, v=.05):
    o = np.zeros(int((n * gap + .05) * SR))
    for k in range(n): c = tone(f, .015, .004, v); i = int(k * gap * SR); o[i:i + len(c)] += c
    return o
for e in EV:
    t, k = e['t'], e['type']; pan = 0
    if k == 'alarm': x = layer(beep(880, .16, .16), np.pad(beep(660, .16, .16), (int(.18 * SR), 0)), np.pad(beep(880, .16, .16), (int(.36 * SR), 0)), np.pad(beep(660, .16, .16), (int(.54 * SR), 0)))
    elif k == 'scan': d = 1.1; tt = t_(d); x = (np.sin(2 * np.pi * 120 * tt) * .05 + bp(noise(d), 800, 5000) * .08) * np.sin(np.pi * tt / d)
    elif k == 'servo': d = .8; tt = t_(d); x = np.sin(2 * np.pi * np.cumsum(300 + 400 * tt / d) / SR) * .04 * np.sin(np.pi * tt / d)
    elif k == 'click': x = click(1.2, .6)
    elif k == 'tick': x = tone(2400, .04, .01, .07)
    elif k == 'sting': x = layer(tone(220, 1.2, .5, .05), bp(noise(1.2), 200, 800) * env_exp(1.2, .4) * .08)
    elif k == 'lock': x = layer(beep(1760, .07, .12), np.pad(ticks(), (int(.08 * SR), 0))); pan = .1
    elif k == 'flare': d = .6; tt = t_(d); x = layer(bp(noise(d), 500, 4000) * (tt / d) * env_exp(d, .5) * .25, np.pad(beep(1320, .12, .12), (int(.45 * SR), 0)))
    elif k == 'count': x = ticks(10, .025, 2800, .05)
    elif k == 'shutter': x = layer(clack(1.5, .5), bp(noise(.05), 1500, 6000) * env_exp(.05, .01) * .3)
    elif k == 'cooldown': d = 2.0; tt = t_(d); x = np.sin(2 * np.pi * np.cumsum(900 - 500 * tt / d) / SR) * .03 * env_exp(d, .9)
    else: continue
    add(fx, np.asarray(x, np.float32), t, 1.0, float(np.clip(pan, -1, 1)))
# the camera's fan: a faint hum whenever it is on (the whole film)
tt = t_(END + .2); fan = (np.sin(2 * np.pi * 96 * tt) * .5 + lp(noise(END + .2), 600) * .5)[:N] * .012; amb[:len(fan)] += fan[:, None]
room = lp(brown(END + .2), 250) * .5   # quiet room tone
room = room[:N] / (np.abs(room).max() + 1e-9) * .05; amb[:len(room)] += room[:, None]
mus, _ = sf.read(os.path.join(HERE, 'out', 'score.wav'), dtype='float32'); music = np.zeros((N, 2), np.float32); n = min(N, len(mus)); music[:n] = mus[:n]
rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-12)
vrms = rms(voice[vr > .05]); music *= vrms / rms(music) * 10 ** (-11 / 20)
duck = 10 ** (-(8 * np.clip(vr * 3, 0, 1)) / 20); k = int(.15 * SR); duck = np.convolve(duck, np.ones(k) / k, 'same')
music *= duck[:, None]
fx *= vrms / (rms(fx[np.abs(fx).sum(1) > 1e-4]) + 1e-9) * 10 ** (-10 / 20)
m = voice + music + fx + amb; m = limit(m / (np.abs(m).max() + 1e-9) * .95, .95)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), m.astype(np.float32), SR); print('mix ok')
