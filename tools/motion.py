"""Local changes, including motion onset, from silent video pixels alone."""
import argparse
from pathlib import Path
import subprocess

import numpy as np
from scipy.ndimage import gaussian_filter


def residual(prev, curr):
    # Estimate a common integer translation by phase correlation. Ignore exposed
    # borders and keep the alignment only when it reduces the typical difference.
    spectrum = np.fft.rfft2(curr) * np.fft.rfft2(prev).conj()
    corr = np.fft.irfft2(spectrum / np.maximum(abs(spectrum), 1e-6), s=curr.shape)
    dy, dx = np.unravel_index(corr.argmax(), curr.shape)
    h,w = curr.shape
    dy,dx = (dy+h//2)%h-h//2, (dx+w//2)%w-w//2
    change = curr-prev
    if (dy or dx) and abs(dx)<=w//8 and abs(dy)<=h//8:
        area = np.s_[max(dy,0):min(h,h+dy),max(dx,0):min(w,w+dx)]
        moved = curr[area]-np.roll(prev,(dy,dx),(0,1))[area]
        if np.mean(abs(moved)) < np.mean(abs(change[area])):
            change.fill(0)
            change[area] = moved
    # Discount brightness changes affecting most of the scene and compression noise.
    diff = abs(change-np.median(change))
    return np.maximum(0,diff-3-2*np.median(diff))


def motion(frames):
    prev = frames[0]
    recent = np.zeros((45,80),np.float32)
    maps = []
    for curr in frames:
        change = residual(prev,curr)
        prev = curr
        energy = change.reshape(45,2,80,2).mean((1,3))
        # Retain ongoing movement and boost activity that just appeared locally.
        onset = np.maximum(0,energy-recent)
        recent = .8*recent + .2*energy
        field = gaussian_filter(energy+onset,1.5)
        mass = field.sum()
        # Broad changes (like cuts) and weak changes carry less weight.
        concentration = 1 - field.mean()**2 / (np.mean(field**2)+1e-8)
        strength = concentration*mass/(mass+field.size)
        maps.append(field*(strength/max(mass,1e-8)))
    return gaussian_filter(np.stack(maps),(.8,0,0)).astype('<f4')


def extract(video,ffmpeg):
    data = subprocess.check_output([ffmpeg,'-nostdin','-v','error','-xerror','-i',str(video),
        '-vf','fps=10,scale=160:90','-pix_fmt','gray','-f','rawvideo','-'])
    frames = np.frombuffer(data,np.uint8).reshape(180,90,160).astype(np.float32)
    result = motion(frames)
    if not np.isfinite(result).all() or result.min()<0 or result.sum((1,2)).max()>1.00001:
        raise ValueError(f'Invalid motion field for {video}')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg',default='ffmpeg')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--v5',action='store_true')
    mode.add_argument('--v4',action='store_true')
    args=parser.parse_args()
    videos=sorted(Path('web/five' if args.v5 else 'web/four' if args.v4 else 'web/three').glob('*.mp4'))
    if len(videos)!=20:
        raise ValueError('Expected all 20 new videos')
    for video in videos:
        field=extract(video,args.ffmpeg)
        with video.with_suffix('.motion').open('xb') as f:
            field.tofile(f)
        print(video.stem,round(float(field.sum((1,2)).mean()),3))
