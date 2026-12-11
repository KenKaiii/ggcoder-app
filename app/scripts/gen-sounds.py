#!/usr/bin/env python3
"""GG's notification sounds: two short, gentle tones, synthesised here (no samples, no
licences), written as WAV and converted to CAF (16-bit linear PCM) with macOS's
afconvert. iOS plays them for pushes (aps.sound) and in the app (Sounds module).

    python3 scripts/gen-sounds.py    -> ios/NitroUI/Sounds/gg-done.caf, gg-ask.caf
"""
import math
import os
import struct
import subprocess
import tempfile
import wave

RATE = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "ios", "NitroUI", "Sounds")


def render(notes, total, level=0.38):
    """Each (freq, start, length, gain, glide) a soft, warm tone: a pure sine with a
    faint octave for warmth, a gentle 15 ms fade-in and a soft tail. glide>0 starts
    that fraction lower and slides up over 70 ms."""
    n = int(RATE * total)
    buf = [0.0] * n
    for freq, start, length, gain, glide in notes:
        s0 = int(RATE * start)
        phase = phase4 = 0.0
        for i in range(int(RATE * length)):
            j = s0 + i
            if j >= n:
                break
            t = i / RATE
            f = freq * (1 - glide * max(0.0, 1 - t / 0.07) ** 2)
            phase += 2 * math.pi * f / RATE
            phase4 += 2 * math.pi * f * 2 / RATE
            attack = 0.5 - 0.5 * math.cos(math.pi * min(1.0, t / 0.015))
            env = attack * math.exp(-t * 9)
            x = math.sin(phase) + 0.08 * math.sin(phase4) * math.exp(-t * 25)
            buf[j] += gain * env * x
    fade = int(RATE * 0.02)
    for k in range(fade):
        buf[n - fade + k] *= 1 - k / fade
    peak = max(abs(v) for v in buf) or 1.0
    scale = level / peak
    return [int(max(-1.0, min(1.0, v * scale)) * 32767) for v in buf]


def write(name, samples):
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, f"{name}.wav")
        with wave.open(wav, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(struct.pack(f"<{len(samples)}h", *samples))
        caf = os.path.abspath(os.path.join(OUT, f"{name}.caf"))
        subprocess.run(["afconvert", "-f", "caff", "-d", "LEI16@44100", wav, caf], check=True)
        print(caf)


os.makedirs(OUT, exist_ok=True)
# Done: two warm notes a major third apart (C5, E5), a soft "all good".
write("gg-done", render([(523.25, 0.0, 0.4, 0.8, 0.0), (659.25, 0.1, 0.5, 1.0, 0.0)], 0.6))
# Needs you: one note that leans gently up into G5 with a faint echo, a soft "hm?".
write("gg-ask", render([(783.99, 0.0, 0.45, 1.0, 0.12), (783.99, 0.16, 0.4, 0.3, 0.12)], 0.6))
