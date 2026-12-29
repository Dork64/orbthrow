"""Rebuild the 20 mono Orbthrow duel cues with Python, NumPy and SciPy."""
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 44100
ROOT = Path(__file__).resolve().parents[2]
BANK = "sounds/orbthrow/duel"
HEADER = "<!-- kv3 encoding:text:version{e21c7f3c-8a33-41c5-9977-a76d3a32aa0d} format:generic:version{7412167c-06e9-4698-aff2-e63eb59037e7} -->"


class Cue:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.mix = np.zeros(2 * RATE)
        self.end = 0

    def layer(self, at, duration, gain, start, stop, *, width=0, attack=.003,
              decay=5, vibrato=0, rate=0, reverse=False):
        t = np.arange(round(duration * RATE)) / RATE
        x = t / duration
        mod = np.sin(2 * np.pi * rate * t)
        freq = start * (stop / start) ** x * (1 + vibrato * mod)
        phase = np.cumsum(freq) * (2 * np.pi / RATE)
        if width:
            # Quadrature modulation of low-pass noise creates a moving band.
            filt = signal.butter(3, width, fs=RATE, output="sos")
            a, b = signal.sosfilt(filt, self.rng.normal(size=(2, len(t))))
            wave = (a * np.cos(phase) + b * np.sin(phase)) * np.sqrt(RATE / (4 * width))
        else:
            wave = np.sin(phase)
        wave *= np.minimum(t / attack, 1) * np.exp(-decay * x)
        wave *= np.clip((duration - t) / .012, 0, 1)
        offset = round(at * RATE)
        self.end = max(self.end, offset + len(t))
        self.mix[offset:offset + len(t)] += gain * (wave[::-1] if reverse else wave)

    def hit(self, at, hz, gain=1, length=.26, reverse=False):
        for ratio, amp in [(1, 1), (1.93, .38), (3.17, .18)]:
            self.layer(at, length, gain * amp, hz * ratio * 2.1, hz * ratio * .48,
                       reverse=reverse)
        self.layer(at + (length - .06 if reverse else 0), .06, gain * .46,
                   2250, 600, width=1450, attack=.001, reverse=reverse)

    def ring(self, at, hz, gain, length):
        for ratio, amp in [(1, 1), (1.017, .37), (2.68, .32), (4.11, .13)]:
            self.layer(at, length, amp * gain, hz * ratio, hz * ratio * .98,
                       attack=.001, decay=3 + ratio)

    def shards(self, at, span, count, hz):
        for dt in sorted(self.rng.uniform(0, span, count)):
            self.ring(at + dt, hz * self.rng.uniform(.6, 1.55),
                      .18 * (1 - dt / span), self.rng.uniform(.05, .24))

    def pcm(self):
        x = self.mix[:self.end]
        x = signal.sosfilt(signal.butter(2, 45, 'highpass', fs=RATE, output='sos'), x)
        x = np.tanh(x * .95)
        x[-441:] *= np.linspace(1, 0, 441)
        peak = np.max(np.abs(x))
        rms = np.sqrt(np.mean(x ** 2))
        assert peak > .05 and rms > .005
        return np.rint(x * min(.79 / peak, .135 / rms) * 32767).astype('<i2')


def synth(name, seed):
    c = Cue(seed)
    s = c.layer
    if name == 'queenofpain_q':  # taut thread snapping
        for f in (125, 253, 382):
            s(0, .28, .3, f, f * 3, attack=.21, decay=.35, vibrato=.04, rate=29)
        c.hit(.267, 310, .88, .11)
        s(.269, .18, .54, 3900, 1070, width=2000)
    elif name == 'queenofpain_w':
        for t in (0, .068):
            s(t, .21, .53, 420, 4700, width=900, attack=.096, decay=2)
        c.ring(.178, 944, .49, .43)
        c.hit(.18, 147, .74)
    elif name == 'queenofpain_e':
        s(0, .45, .71, 3200, 440, width=990, reverse=True, decay=2)
        s(.05, .4, .27, 1050, 340, reverse=True, vibrato=.06, rate=14)
    elif name == 'queenofpain_r':
        s(0, .66, .72, 230, 2150, width=520, attack=.39, decay=.7)
        for i in range(1, 6):
            s(0, .58, .48 / i, 137*i, 754*i, attack=.44, decay=.3, vibrato=.05, rate=17)
        c.hit(.565, 65, 1.1, .53)
    elif name == 'faceless_void_q':
        c.hit(0, 91, length=.244, reverse=True)
        c.hit(.244, 91, .88, .38)
        s(.245, .44, .36, 880, 78, vibrato=.24, rate=19)
    elif name == 'faceless_void_w':
        for i in range(4):
            s(0, .49, .44 / (i+1), 960 + i*492, 242 + i*173,
              vibrato=.24, rate=24 + i)
        c.ring(.036, 1532, .22, .29)
    elif name == 'faceless_void_e':
        c.hit(0, 510, .68, .058)
        c.hit(.147, 73, 1.15, .41)
        s(.148, .28, .58, 875, 180, width=580)
    elif name == 'faceless_void_r':
        c.ring(0, 732, .38, .11)
        c.hit(.21, 107, 1, .51)
        s(.21, .51, .65, 5300, 560, width=2400)
        c.shards(.21, .48, 34, 1710)
    elif name == 'bloodseeker_q':
        c.hit(0, 67, 1, .31)
        c.hit(.218, 55, .91, .43)
    elif name == 'bloodseeker_w':
        for f in (280, 620, 1600):
            s(0, .325, .42, f, f*2.7, width=f*.42, attack=.24, decay=.42,
              vibrato=.31, rate=47)
        c.hit(.313, 96, 1.3, .37)
        c.hit(.35, 213, .59, .15)
    elif name == 'bloodseeker_e':
        for i, t in enumerate((0, .249, .425, .548)):
            c.hit(t, 58 + 6*i, .53 + .15*i, .19)
    elif name == 'bloodseeker_r':
        s(0, .61, .57, 410, 1800, width=640, attack=.31, decay=1)
        for t in (0, .29):
            s(t, .41, .8, 77, 156, vibrato=.09, rate=13, decay=3)
            s(t, .3, .47, 150, 490, width=175)
    elif name == 'drow_ranger_q':
        c.ring(0, 1760, .33, .38)
        c.hit(.177, 82, 1, .43)
        c.shards(.16, .32, 24, 1060)
        s(.17, .37, .59, 3700, 280, width=1570)
    elif name == 'drow_ranger_w':
        for f, g in ((570, 2100), (2100, 570)):
            t = 0 if f < g else .203
            s(t, .26, .77, f, g, width=744, attack=.097, decay=1.5)
            s(t, .25, .26, f*.69, g*.69, attack=.095, decay=2)
    elif name == 'drow_ranger_e':
        s(0, .21, .39, 3620, 990, width=1050)
        for i in range(3):
            c.hit(.066 + .039*i, 277 + i*98, .83, .069)
    elif name == 'drow_ranger_r':
        s(0, .103, .43, 1490, 5200, width=920, attack=.071, decay=.7)
        c.hit(.093, 131, 1.1, .25)
        c.ring(.093, 627, .57, .41)
        s(.104, .28, .27, 3400, 720)
    elif name == 'luna_q':
        c.hit(0, 177, .72, .12)
        for f in (238, 381, 515):
            s(0, .42, .41, f, f*.88, decay=4)
    elif name == 'luna_w':
        for i in range(3):
            f = 810 * 2**(i/6)
            s(i*.105, .17, .41, f, f*1.04, vibrato=.071, rate=74, decay=2)
            s(i*.105, .18, .44, f*3, f*2, width=770)
    elif name == 'luna_e':
        for i, f in enumerate((493, 619, 741)):
            c.ring(i*.109, f, .43, .39)
            c.hit(i*.109, f*.26, .5, .127)
    elif name == 'luna_r':
        for i in range(1, 10):
            s(0, .68, .46 / np.sqrt(i), 159*i, 59*i, vibrato=.19, rate=32,
              attack=.094, decay=2.3)
        s(0, .67, .6, 890, 210, width=460, attack=.115, decay=2)
        s(.28, .38, .32, 550, 2650, width=990, attack=.07)
    else:
        raise ValueError(name)
    return c.pcm()


def main():
    folder = ROOT / BANK
    events = ROOT / "soundevents/orbthrow_duel.vsndevts"
    folder.mkdir(parents=True, exist_ok=True)
    events.parent.mkdir(parents=True, exist_ok=True)
    lines = [HEADER, "{"]
    for hero in ("queenofpain", "faceless_void", "bloodseeker", "drow_ranger", "luna"):
        for slot in "qwer":
            name = f"{hero}_{slot}"
            wavfile.write(folder / f"{name}.wav", RATE, synth(name, sum(map(ord, name))))
            lines.extend([f"    Orbthrow.Duel.{name} =", "    {",
                          '        type = "dota_src1_3d"', '        volume = 0.65',
                          '        pitch = 1.0', '        soundlevel = 80.0',
                          '        limiter_on = 1.0',
                          f'        vsnd_files = "{BANK}/{name}.vsnd"', "    }"])
    events.write_text("\n".join(lines + ["}", ""]), encoding="utf-8")


if __name__ == "__main__":
    main()
