"""Generate time-aligned visual envelopes. Does not write audio or station data."""
import base64
import json
from pathlib import Path
import subprocess
import numpy as np

FPS = 24
RATE = 24000
SIZE = 2048
# Eleven logarithmic columns. Keep the existing morph/cube envelope independent.
EDGES = [28, 62, 105, 175, 290, 480, 800, 1320, 2180, 3600, 6000, 11000]

def levels(path):
    raw = subprocess.run(['ffmpeg','-nostdin','-v','error','-i',str(path),'-map','0:a:0',
                          '-vn','-ar',str(RATE),'-ac','1','-f','f32le','-'],
                          capture_output=True,check=True).stdout
    samples = np.frombuffer(raw,dtype='<f4')
    # Centre each measurement on the media timestamp, including the first one.
    frames = np.lib.stride_tricks.sliding_window_view(
        np.pad(samples, SIZE//2), SIZE)[::RATE//FPS]
    spectrum = np.abs(np.fft.rfft(frames*np.hanning(SIZE),axis=1))
    frequency = np.fft.rfftfreq(SIZE,1/RATE)
    def energy(low,high):
        band = spectrum[:,(frequency>=low)&(frequency<high)]
        rms = np.sqrt((band**2).sum(axis=1))
        ref = max(1e-5,np.percentile(rms,98.5))
        floor = min(.38,np.percentile(rms,12)/ref)
        return np.clip((rms/ref-.65*floor)/(1-.65*floor),0,1)**.7
    bass = energy(28,165)
    mid = energy(165,1800)
    air = energy(1800,10800)
    flux = np.maximum(0,np.diff(np.sqrt(spectrum),axis=0,prepend=0)).sum(axis=1)
    attacks = np.maximum(0,flux-np.convolve(flux,np.ones(13)/13,mode='same')*.92)
    attacks = np.clip(attacks/max(1e-6,np.percentile(attacks,98.8)),0,1)
    # Four bits per level. Two bytes per frame for the original visualizer.
    bands = np.rint(np.column_stack([bass,mid,air,attacks])*15).astype('uint8')
    packed = (bands[:,::2]<<4)|bands[:,1::2]
    # The equalizer loads its own file on demand. Flatten rows before packing
    # so the last nibble is padding only when the number of frames is odd.
    columns = np.column_stack([energy(a,b) for a,b in zip(EDGES, EDGES[1:])])
    values = np.rint(columns.ravel()*15).astype('uint8')
    if values.size % 2:
        values = np.append(values, np.uint8(0))
    eq = (values[::2]<<4)|values[1::2]
    return tuple(base64.b64encode(v.tobytes()).decode('ascii') for v in (packed,eq))

def update(docs,paths):
    dest = docs/'visual-levels.json'
    eq_dest = docs/'equalizer.json'
    data = json.loads(dest.read_text()) if dest.exists() else {}
    eq = json.loads(eq_dest.read_text()) if eq_dest.exists() else {}
    if data.get('fps') != FPS:
        data = {'fps':FPS,'tracks':{}}
    if eq.get('fps') != FPS or eq.get('edges') != EDGES:
        eq = {'fps':FPS,'edges':EDGES,'tracks':{}}
    for path in paths:
        data['tracks'][path], eq['tracks'][path] = levels(docs/path)
    for target, payload in ((dest,data), (eq_dest,eq)):
        tmp = target.with_suffix('.tmp')
        tmp.write_text(json.dumps(payload,separators=(',',':'))+'\n')
        tmp.replace(target)

if __name__ == '__main__':
    docs = Path(__file__).resolve().parents[1]/'docs'
    tracks = json.loads((docs/'station.json').read_text())['tracks']
    update(docs,[item['src'] for item in tracks])
