"""Re-encode the game's sound files small (no ffmpeg needed): miniaudio decodes, lameenc encodes.

Short effects (sfx/) become mono 64 kbps; crowd and room loops stay stereo at 80 kbps (the crowd's width matters).
Voice lines (vo/) become mono 56 kbps, every line levelled to the same loudness (-19 dBFS RMS) with peaks held at -1 dBFS,
so lines sit evenly one after another. Music (music/) stays stereo at 96 kbps, levelled to -20 dBFS RMS (it sits under the UI);
music/menu_loop.mp3 is a loop and is not trimmed. If miniaudio/lameenc are not installed, ffmpeg is used to decode and encode.
Quiet lead-in/tail is trimmed from one-shots (not loops), peaks are normalised to -1 dBFS (room tones to -30 dBFS RMS), and each file's length and
loudness are printed so silent or clipped generations stand out. The originals are kept once in tools/.cache/audio_src/.

  python tools/compress/audio_slim.py            # all of public/assets/audio
  python tools/compress/audio_slim.py crowd/     # only paths starting with this
"""
import array
import math
import pathlib
import shutil
import sys

import subprocess

try:
    import lameenc
    import miniaudio
except ImportError:  # fall back to ffmpeg on the PATH
    lameenc = miniaudio = None

ROOT = pathlib.Path(__file__).resolve().parents[2]
AUDIO = ROOT / "public" / "assets" / "audio"
CACHE = ROOT / "tools" / ".cache" / "audio_src"
LOOPS = ("crowd/ambience_", "ambience/", "music/menu_loop")


def decode(src, ch, rate):
    if miniaudio:
        dec = miniaudio.decode_file(str(src), output_format=miniaudio.SampleFormat.SIGNED16, nchannels=ch, sample_rate=rate)
        return array.array("h", dec.samples)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-f", "s16le", "-ac", str(ch), "-ar", str(rate), "-"],
                         check=True, capture_output=True).stdout
    return array.array("h", raw)


def encode(s, ch, rate, kbps):
    if lameenc:
        enc = lameenc.Encoder()
        enc.set_bit_rate(kbps)
        enc.set_in_sample_rate(rate)
        enc.set_channels(ch)
        enc.set_quality(2)
        return enc.encode(s.tobytes()) + enc.flush()
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ac", str(ch), "-ar", str(rate), "-i", "-",
                           "-codec:a", "libmp3lame", "-b:a", f"{kbps}k", "-map_metadata", "-1", "-f", "mp3", "-"],
                          input=s.tobytes(), check=True, capture_output=True).stdout


def main(prefixes):
    for f in sorted(AUDIO.rglob("*.mp3")):
        rel = f.relative_to(AUDIO).as_posix()
        if prefixes and not any(rel.startswith(p) for p in prefixes):
            continue
        src = CACHE / rel
        if not src.exists():
            src.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, src)
        voice = rel.startswith("vo/")
        music = rel.startswith("music/")
        stereo = rel.startswith(("crowd/", "ambience/", "music/"))
        ch = 2 if stereo else 1
        rate = 44100
        s = decode(src, ch, rate)
        if not s:
            print(f"{rel:34s} EMPTY - skipped")
            continue
        loop = rel.startswith(LOOPS)
        if not loop:
            # Trim silence (below -50 dBFS) at both ends, keeping 10 ms of lead-in.
            thr = 32768 * 10 ** (-50 / 20)
            frames = len(s) // ch
            def loud(i):
                return max(abs(s[i * ch + c]) for c in range(ch)) > thr
            a = 0
            while a < frames and not loud(a):
                a += 1
            b = frames - 1
            while b > a and not loud(b):
                b -= 1
            a = max(0, a - int(0.01 * rate))
            b = min(frames - 1, b + int(0.03 * rate))
            s = s[a * ch:(b + 1) * ch]
        peak = max(1, max(abs(x) for x in s))
        g = (32768 * 10 ** (-1 / 20)) / peak
        if rel.startswith("ambience/"):
            # Room tones: all to the same quiet loudness (-30 dBFS RMS), never past the peak limit. Lifting a near-silent
            # one to full scale would make its hiss a roar.
            r0 = math.sqrt(sum(x * x for x in s) / max(1, len(s))) / 32768
            g = min(g, 10 ** (-30 / 20) / max(r0, 1e-6))
        if voice or music:
            # Same loudness line to line (voice) or track to track (music), never past the -1 dBFS peak.
            r0 = math.sqrt(sum(x * x for x in s) / max(1, len(s))) / 32768
            g = min(g, 10 ** ((-20 if music else -19) / 20) / max(r0, 1e-6))
        s = array.array("h", (max(-32768, min(32767, int(x * g))) for x in s))
        rms = math.sqrt(sum(x * x for x in s) / max(1, len(s))) / 32768
        data = encode(s, ch, rate, 96 if music else 56 if voice else 80 if stereo else 64)
        f.write_bytes(data)
        secs = len(s) / ch / rate
        print(f"{rel:34s} {secs:5.2f}s  peak gain {20*math.log10(g):+5.1f} dB  rms {20*math.log10(max(rms,1e-6)):6.1f} dBFS  {len(data)//1024:4d} KB")


if __name__ == "__main__":
    main(sys.argv[1:])
