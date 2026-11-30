import subprocess
import numpy as np
import imageio_ffmpeg

SRC = r'C:\Users\grdmx177\Desktop\New Song (14) (1).mp3'
OUT_DIR = r'D:\s\AUDIO DIGITAL!\promo'
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

import os
os.makedirs(OUT_DIR, exist_ok=True)

# Decode mono 22050 PCM
raw = subprocess.check_output([
    FFMPEG, '-v', 'error', '-i', SRC,
    '-ac', '1', '-ar', '22050', '-f', 's16le', '-acodec', 'pcm_s16le', 'pipe:1'
])
y = np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768.0
sr = 22050
dur = len(y) / sr

# Energy envelope (50 ms hops)
hop = int(sr * 0.05)
frames = len(y) // hop
env = np.array([np.sqrt(np.mean(y[i*hop:(i+1)*hop] ** 2)) for i in range(frames)])

# BPM from onset-strength autocorrelation
onset = np.maximum(0, np.diff(env))
onset -= onset.mean()
corr = np.correlate(onset, onset, mode='full')[len(onset)-1:]
bpm_candidates = np.arange(70, 200, 0.25)
scores = []
for bpm in bpm_candidates:
    lag = int(60.0 / bpm / 0.05)
    if lag < 1 or lag >= len(corr):
        continue
    scores.append((corr[lag], bpm))
best = max(scores) if scores else (0, 0)
bpm = best[1]
# Fold into 70-140 range
while bpm > 140:
    bpm /= 2
while bpm < 70:
    bpm *= 2

# Loudest 15-second window
win = int(15 / 0.05)
means = np.convolve(env, np.ones(win)/win, mode='valid')
start_idx = int(np.argmax(means))
hook_start = start_idx * 0.05
hook_score = float(means[start_idx])

# Peak position
peak_idx = int(np.argmax(env))
peak_time = peak_idx * 0.05

print(f'Длительность: {dur:.1f} с')
print(f'Примерный BPM: {bpm:.1f}')
print(f'Самый громкий 15-секундный фрагмент: {hook_start:.1f}-{hook_start+15:.1f} с (энергия {hook_score:.3f})')
print(f'Пик громкости: {peak_time:.1f} с')

# Export ready hook snippets (15 s each)
clips = {
    'hook_start_0-15s': 0.0,
    'hook_loud_15s': hook_start,
    'hook_peak_15s': max(0, peak_time - 5),
}
for name, start in clips.items():
    out = os.path.join(OUT_DIR, name + '.mp3')
    subprocess.run([
        FFMPEG, '-y', '-v', 'error', '-ss', f'{start:.2f}', '-i', SRC,
        '-t', '15', '-c:a', 'libmp3lame', '-b:a', '192k', out
    ], check=True)
    print('Создан:', out)
