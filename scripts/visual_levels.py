"""Generate time-aligned visual envelopes. Does not write audio or station data."""
import base64
import json
from pathlib import Path
import subprocess
import numpy as np

FPS = 24
RATE = 24000
SIZE = 2048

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
    # Two bytes per frame, four levels only. No PCM or frequency bins are stored.
    bands = np.rint(np.column_stack([bass,mid,air,attacks])*15).astype('uint8')
    packed = (bands[:,::2]<<4)|bands[:,1::2]
    return base64.b64encode(packed.tobytes()).decode('ascii')

def update(docs,paths):
    dest = docs/'visual-levels.json'
    data = json.loads(dest.read_text()) if dest.exists() else {}
    if data.get('fps') != FPS:
        data = {'fps':FPS,'tracks':{}}
    for path in paths:
        data['tracks'][path] = levels(docs/path)
    tmp = dest.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,separators=(',',':'))+'\n')
    tmp.replace(dest)

if __name__ == '__main__':
    docs = Path(__file__).resolve().parents[1]/'docs'
    tracks = json.loads((docs/'station.json').read_text())['tracks']
    update(docs,[item['src'] for item in tracks])
