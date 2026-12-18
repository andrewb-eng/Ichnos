"""Prepare silent 18 s stimuli and fixed UNISAL probability maps. No viewer data input."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
import types

import torch
from torch.nn import functional as F

WEIGHTS = '4a9157411f1741d588b15670d15295e998805648b8b6348599fe447298338481'
ROOT = Path(__file__).resolve().parents[1]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_model(source):
    # The upstream package's training entry point imports optional training dependencies.
    package = types.ModuleType('unisal')
    package.__path__ = [str(source.resolve()/'unisal')]
    sys.modules['unisal'] = package
    from unisal.model import UNISAL

    base = source / 'training_runs/pretrained_unisal'
    weights = base / 'weights_best.pth'
    if sha(weights) != WEIGHTS:
        raise ValueError('Unexpected UNISAL checkpoint')
    cfg = json.loads((base / 'UNISAL.json').read_text())
    cfg['cnn_cfg']['pretrained'] = False
    model = UNISAL(**cfg)
    state = torch.load(weights, map_location='cpu', weights_only=True)
    model.load_state_dict(state, strict=True)
    pre = json.loads((base / 'DHF1KDataset.json').read_text())['preproc_cfg']
    return model.eval(), *(torch.tensor(pre[k]).reshape(1,3,1,1) for k in ('rgb_mean','rgb_std'))


def convert(ffmpeg, src, start, video):
    subprocess.run([ffmpeg,'-nostdin','-v','error','-xerror','-n','-ss',str(start),'-i',str(src),
                    '-an','-sn','-map_metadata','-1','-vf',
                    'fps=30,scale=854:480:force_original_aspect_ratio=increase,crop=854:480,setsar=1',
                    '-frames:v','540','-pix_fmt','yuv420p','-c:v','libx264','-crf','18',
                    '-movflags','+faststart',str(video)], check=True)


@torch.inference_mode()
def generate(ffmpeg, video, net):
    model, mean, std = net
    raw = subprocess.check_output([ffmpeg,'-nostdin','-v','error','-xerror','-i',str(video),
                                   '-vf','scale=384:224:flags=lanczos','-pix_fmt','rgb24','-f','rawvideo','-'])
    if len(raw) != 540*224*384*3:
        raise ValueError(f'{video} has {len(raw)//(224*384*3)} frames, expected 540')
    frames = torch.frombuffer(bytearray(raw), dtype=torch.uint8).reshape(540,224,384,3).permute(0,3,1,2)
    bins = torch.zeros(180,45,80)
    # Five interleaved recurrent streams. Keep state across chunks within each stream.
    for phase in range(5):
        hidden = [None]
        for start in range(phase,540,60):
            x = frames[start:start+60:5].float().div_(255).sub_(mean).div_(std).contiguous()
            logp,hidden = model(x[None],source='DHF1K',target_size=(360,640),h0=hidden,
                                static=False,return_hidden=True)
            p = logp[0].exp()
            # Sum 8x8 pixel blocks to preserve total probability mass.
            grid = F.avg_pool2d(p,8)[:,0]*64
            mass = grid.sum((1,2),keepdim=True)
            if grid.shape != (12,45,80) or not (mass-1).abs().max() < 0.001:
                raise ValueError(f'Invalid UNISAL output at frame {start}')
            bins[torch.arange(start,start+60,5)//3] += grid / mass / 3
    padded = torch.cat([bins[:1],bins,bins[-1:]])
    maps = (padded[:-2] + 2*bins + padded[2:])/4
    if not torch.allclose(maps.sum((1,2)),torch.ones(180),atol=1e-6) or not (maps>0).all():
        raise ValueError(f'Invalid probabilities for {video}')
    return maps.numpy().astype('<f4')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg',default='ffmpeg')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--v5',action='store_true')
    mode.add_argument('--v4',action='store_true')
    mode.add_argument('--v3',action='store_true',help='Build the separate 20-clip comparison set')
    parser.add_argument('--source',type=Path,default=ROOT/'work/unisal/unisal-master')
    args = parser.parse_args()
    torch.set_num_threads(4)
    torch.manual_seed(42)
    net = load_model(args.source)
    output = ROOT / ('web/five' if args.v5 else 'web/four' if args.v4 else 'web/three' if args.v3 else 'web/twenty')
    output.mkdir(exist_ok=True)
    manifest = ROOT / ('web/five-films.js' if args.v5 else 'web/four-films.js' if args.v4 else 'web/new-films.js' if args.v3 else 'web/films.js')
    films = json.loads(manifest.read_text().removeprefix('export const films = '))
    for key, info in films.items():
        if not key.isalnum():
            raise ValueError(key)
        source = ROOT/('work/five/raw' if args.v5 else 'work/twenty/raw')/(key+'.webm')
        if sha(source) != info['sha256']:
            raise ValueError(f'Source changed for {key}')
        begin = time.monotonic()
        video = output/(key+'.mp4')
        dest = output/(key+'.f32')
        convert(args.ffmpeg,source,info['start'],video)
        maps = generate(args.ffmpeg,video,net)
        with dest.open('xb') as f:
            maps.tofile(f)
        print(key,round(time.monotonic()-begin,2),'seconds',sha(video),sha(dest),flush=True)
