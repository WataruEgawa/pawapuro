"""Render the game's five original themes with FluidSynth, TimGM6mb and ffmpeg."""
import ctypes as c
from pathlib import Path
import subprocess

import numpy as np

OUT = Path(__file__).resolve().parents[1] / "assets" / "music"
OUT.mkdir(exist_ok=True)
RATE = 44100
# Tempo, then bars of (chord root, minor, melody [sixteenth, MIDI note, length]).
THEMES = {
    "title": (154, [
        (50, 0, [[0,74,3], [4,77,3], [8,81,5], [14,79,2]]),
        (46, 0, [[0,77,4], [6,74,2], [8,72,6]]),
        (53, 0, [[0,72,2], [2,74,2], [4,77,4], [9,81,3], [12,84,4]]),
        (48, 0, [[0,79,4], [6,76,2], [8,74,6]]),
        (50, 0, [[0,74,3], [4,77,3], [8,81,4], [12,86,4]]),
        (46, 0, [[0,84,3], [4,81,3], [8,77,6]]),
        (55, 1, [[0,79,3], [4,82,3], [8,86,4], [12,84,4]]),
        (48, 0, [[0,81,4], [6,79,2], [8,76,3], [12,74,3]]),
    ]),
    "game": (166, [
        (38, 1, [[0,62,2], [3,65,2], [6,69,3], [10,67,2], [13,65,2]]),
        (46, 0, [[0,65,3], [4,70,3], [8,69,2], [12,65,3]]),
        (48, 0, [[0,67,2], [3,72,2], [6,76,4], [12,74,3]]),
        (45, 0, [[0,73,4], [6,69,2], [9,76,3], [13,73,2]]),
        (38, 1, [[0,74,2], [3,72,2], [6,69,3], [10,65,2], [13,69,3]]),
        (46, 0, [[0,70,4], [6,74,2], [8,77,3], [12,74,3]]),
        (43, 1, [[0,67,3], [4,70,3], [8,74,4], [13,70,2]]),
        (45, 0, [[0,73,2], [3,76,2], [6,81,4], [12,76,3]]),
    ]),
    "chance": (184, [
        (50, 1, [[0,74,2], [2,74,2], [4,77,3], [8,81,4], [13,84,2]]),
        (48, 0, [[0,79,3], [4,76,2], [6,79,2], [8,84,6]]),
        (46, 0, [[0,77,2], [2,77,2], [4,82,3], [8,81,2], [10,77,2], [12,74,3]]),
        (48, 0, [[0,76,2], [2,79,2], [4,84,4], [9,86,3], [13,84,2]]),
        (50, 1, [[0,86,3], [4,81,3], [8,77,2], [10,81,2], [12,86,4]]),
        (53, 0, [[0,84,3], [4,81,3], [8,77,4], [13,81,2]]),
        (55, 1, [[0,82,2], [3,86,2], [6,89,3], [10,86,2], [13,82,3]]),
        (57, 0, [[0,85,4], [5,88,3], [8,93,5], [14,88,2]]),
    ]),
    "defense": (164, [
        (40, 1, [[0,64,3], [6,67,2], [10,71,3]]),
        (40, 1, [[0,76,2], [4,74,2], [8,71,5]]),
        (36, 0, [[0,72,3], [5,67,3], [10,64,4]]),
        (38, 0, [[0,66,2], [3,69,2], [6,74,4], [12,69,3]]),
        (40, 1, [[0,64,3], [4,67,3], [8,71,4], [14,74,2]]),
        (43, 0, [[0,79,3], [4,74,3], [8,71,5]]),
        (36, 0, [[0,76,4], [6,72,3], [10,67,3]]),
        (35, 0, [[0,75,3], [4,71,2], [8,78,4], [13,75,2]]),
    ]),
    "final": (180, [
        (45, 1, [[0,69,2], [2,72,2], [4,76,4], [9,81,3], [13,79,2]]),
        (41, 0, [[0,77,4], [6,72,2], [8,69,4], [13,72,2]]),
        (48, 0, [[0,76,3], [4,79,3], [8,84,4], [13,83,2]]),
        (43, 0, [[0,79,2], [3,74,2], [6,71,3], [10,74,2], [13,79,3]]),
        (45, 1, [[0,81,3], [4,84,3], [8,88,5], [14,84,2]]),
        (41, 0, [[0,89,3], [4,88,3], [8,84,3], [12,81,3]]),
        (38, 1, [[0,77,2], [2,81,2], [4,86,4], [9,84,3], [13,81,2]]),
        (40, 0, [[0,80,3], [4,83,3], [8,88,6]]),
    ]),
}

# (General MIDI program, pan, channel volume)
BAND = [
    (56, 56, 99), (65, 87, 82), (57, 36, 76),  # trumpet, alto, trombone
    (29, 24, 83), (33, 64, 114), (0, 94, 86),  # rhythm, bass, piano
    (48, 77, 72), (30, 101, 73), (18, 54, 75), # strings, guitar, organ
    (0, 64, 119),                              # drum kit
]


def arrange(name, bars):
    events = []
    rush = name in ("chance", "final")
    defense = name == "defense"
    # Play the last two bars first so cymbals, held notes and reverb wrap.
    for bar in range(-2, 16):
        def note(ch, start, pitch, length, velocity):
            tick = (bar + 2) * 16 + start
            events.append((tick, ch, pitch, velocity))
            events.append((tick + length, ch, pitch, 0))

        root, minor, lead = bars[bar % 8]
        bass = root - 12 if root >= 45 else root
        third = 3 if minor or (name == "title" and bar % 4 == 0) else 4
        triad = [bass + n for n in (24, 24 + third, 31)]
        reprise = bar >= 8 or bar < 0
        fill = bar % 4 == 3
        # Alternate the brass and reed sections. Bring in answering riffs
        # under the sustained melody notes on the second pass.
        for start, pitch, length in lead:
            solo = (bar % 8 < 4 and defense) or (bar % 8 >= 4 and name == "game")
            note(1 if solo else 0, start, pitch, length * .91, 105 if length > 2 else 96)
            if reprise or rush:
                note(0 if solo else 1, start + .06, pitch - 12, length * .81, 86)
            if length >= 4:
                for i, offset in enumerate((1.9, 2.9)):
                    note(5, start + offset, triad[2 - i] + 12, .93, 83)
                if reprise:
                    note(2, start + 2, bass + 19, 1.6, 90)
        for k in range(8):
            velocity = 112 if k % 2 == 0 else 94
            step = k * 2
            walk = [0, 0, 7, 0, 12, 0, 7, 12 if fill else 7]
            note(4, step, bass + walk[k], 1.75, velocity)
            if step in (0, 6, 8, 14) or not defense:
                accent = step in (0, 6, 8, 14)
                for offset in (0, 7, 12):
                    note(3, step, bass + offset, 1.65 if accent else .8, 87 if accent else 60)
                    if reprise:
                        note(7, step + .09, bass + offset, 1.21, 79 if accent else 54)
            if k % 2 == 1:
                for i, pitch in enumerate(triad):
                    note(8 if defense else 5, step + .055*i, pitch, 1.25, 85)
            note(9, step, 46 if k == 7 else 42, .75, 78 if k % 2 == 0 else 62)
        if reprise or name in ("title", "final"):
            for pitch in triad:
                note(6, 0, pitch, 15.9, 78)
        for pos in ([0, 2, 6, 8, 10, 14] if rush else [0, 6, 8, 11, 14]):
            note(9, pos, 36, .8, 122 if pos % 4 == 0 else 104)
        for pos in (4, 12):
            note(9, pos, 38, .9, 118)
            if rush or name == "title":
                note(9, pos + .05, 39, .7, 95)
        if bar % 4 == 0:
            note(9, 0, 49, 4, 104)
        if fill:
            for i, pitch in enumerate((50, 47, 45, 38) if bar % 8 == 7 else (38, 38, 47, 43)):
                if i or pitch != 38:
                    note(9, 12 + i, pitch, .7, 86 + i * 9)
    return sorted(events)


def render(name, bpm, bars):
    fs = c.CDLL("libfluidsynth.so.3")
    fs.new_fluid_settings.restype = fs.new_fluid_synth.restype = c.c_void_p
    settings = c.c_void_p(fs.new_fluid_settings())
    fs.fluid_settings_setnum(settings, b"synth.sample-rate", c.c_double(RATE))
    synth = c.c_void_p(fs.new_fluid_synth(settings))
    try:
        if fs.fluid_synth_sfload(synth, b"/usr/share/sounds/sf2/TimGM6mb.sf2", 1) < 0:
            raise RuntimeError("Install timgm6mb-soundfont to render the score")
        for ch, (program, pan, level) in enumerate(BAND):
            fs.fluid_synth_program_change(synth, ch, program)
            fs.fluid_synth_cc(synth, ch, 10, pan)
            fs.fluid_synth_cc(synth, ch, 7, level)
            fs.fluid_synth_cc(synth, ch, 91, 32 if ch != 4 else 8)
        samples = lambda t: round(t * RATE * 15 / bpm)
        end = samples(18 * 16)
        mix = np.zeros((end, 2), dtype=np.float32)
        output = c.c_void_p(mix.ctypes.data)
        cur = 0
        for tick, ch, pitch, velocity in arrange(name, bars) + [(288, 0, 0, 0)]:
            stop = min(end, samples(tick))
            if stop > cur:
                fs.fluid_synth_write_float(synth, stop - cur, output, 2*cur, 2, output, 2*cur+1, 2)
                cur = stop
            if velocity:
                fs.fluid_synth_noteon(synth, ch, pitch, velocity)
            else:
                fs.fluid_synth_noteoff(synth, ch, pitch)
    finally:
        fs.delete_fluid_synth(synth)
        fs.delete_fluid_settings(settings)
    mix = mix[samples(32):]
    mix = np.tanh(mix * (.175 / np.sqrt(np.mean(mix**2))))
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE),
        "-ac", "2", "-i", "pipe:0", "-codec:a", "libmp3lame", "-b:a", "160k",
        str(OUT / (name + ".mp3"))
    ], input=mix.tobytes(), check=True)


if __name__ == "__main__":
    for title, score in THEMES.items():
        render(title, *score)
