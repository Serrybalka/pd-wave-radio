"""Append one master. Run from the site root with Python 3, ffmpeg and numpy.
python scripts/add_track.py source.wav 'Название трека' 'Тема ролика'
Repackage and deploy the site to put these changes on air.
"""
import argparse, json, os, re, subprocess, time
from pathlib import Path
import numpy as np

def ff(src, *args):
    return subprocess.run(['ffmpeg','-nostdin','-hide_banner','-nostats','-i',str(src),'-map','0:a:0','-vn',*args],check=True,capture_output=True)

def scale(x,exponent,maxval):
    return np.rint((x / max(1e-8, np.percentile(x,98))).clip(0,1)**exponent * maxval).astype(int)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('name')
    parser.add_argument('theme')
    args=parser.parse_args()
    file=Path('docs/station.json')
    cfg=json.loads(file.read_text())
    if not args.name.strip() or any(x['name']==args.name for x in cfg['tracks']):
        raise ValueError('Укажите новое название трека')
    audio=ff(args.source,'-af','ebur128=peak=true:framelog=verbose','-ar','24000','-ac','1','-f','f32le','-')
    samples=np.frombuffer(audio.stdout,dtype='<f4')
    if len(samples)<24000 or np.max(np.abs(samples))<1e-5:
        raise ValueError('Не найдена музыка')
    log=audio.stderr.decode(errors='replace')
    loud=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',log)[-1])
    peak=float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS',log)[-1])
    gain=min(-18.5-loud,-1.7-peak)
    samples2=samples**2
    bins=np.sqrt([part.mean() for part in np.array_split(samples2,123)])
    rms=np.sqrt(samples2[:samples.size//1200*1200].reshape(-1,1200).mean(axis=1))
    power=''.join(format(i,'x') for i in scale(np.convolve(rms,[.2,.6,.2],'same'),.78,15))
    rel='audio/%02d.mp3'%(len(cfg['tracks'])+1)
    target=file.parent/rel
    if target.exists(): raise FileExistsError(target)
    ff(args.source,'-n','-af','volume=%.2fdB'%gain,'-c:a','libmp3lame','-b:a','192k','-ac','2','-ar','48000','-map_metadata','-1','-metadata','title='+args.name,'-metadata','album=Волна продуктового дизайна',str(target))
    # Keep the current rotation aligned when the playlist grows.
    cycle_ms=round(1000*sum(t['duration'] for t in cfg['tracks']))
    now=time.time_ns()//1000000
    cfg['epoch']+=((now-cfg['epoch'])//cycle_ms)*cycle_ms
    cfg['tracks'].append(dict(name=args.name,theme=args.theme,src=rel,duration=round(samples.size/24000,5),wave=scale(bins,.72,98).tolist(),power=power))
    tmp=file.with_suffix('.tmp')
    tmp.write_text(json.dumps(cfg,ensure_ascii=False,separators=(',',':')))
    os.replace(tmp,file)
    # The visualizer can still use the basic power envelope if analysis fails.
    try:
        from visual_levels import update
        update(file.parent,[rel])
    except (OSError,ValueError,ImportError,subprocess.CalledProcessError) as err:
        print("Для трека доступна базовая визуализация.",err)
    print(args.name,rel,len(cfg['tracks']))
if __name__=='__main__': main()
