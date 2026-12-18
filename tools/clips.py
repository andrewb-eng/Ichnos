"""Read the six natural-scene clips from the public Dorr et al. archive and prepare silent MP4s."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import struct, zipfile, subprocess, zlib
from imageio_ffmpeg import get_ffmpeg_exe

url = 'https://www.inb.uni-luebeck.de/fileadmin/files/publications/inb-toolsdemos/FILES/movies-m2t.zip'
clips = ['street', 'bumblebee', 'holsten_gate', 'doves', 'ducks_children', 'puppies']
out = Path(__file__).resolve().parents[1]/'web/clips'
work = Path('work/clips')
work.mkdir(exist_ok=True,parents=True)

def fetch(byte_range, limit):
    return subprocess.check_output(['curl','-fsSL','--range',byte_range,'--max-filesize',str(limit),url])

def prepare(name):
    f = work/(name+'.m2t')
    info = archive.getinfo(''+name+'.m2t')
    if not f.exists():
        offset = info.header_offset + base
        data = fetch(f'{offset}-{offset+info.compress_size+511}', info.compress_size+512)
        assert data.startswith(b'PK\x03\x04') and info.compress_type == zipfile.ZIP_DEFLATED
        start = 30 + sum(struct.unpack_from('<HH',data,26))
        payload = zlib.decompress(data[start:start+info.compress_size],-15)
        if zlib.crc32(payload) != info.CRC:
            raise ValueError(name)
        f.write_bytes(payload)
    if zlib.crc32(f.read_bytes()) != info.CRC:
        raise ValueError(str(f))
    print('Verified',name,flush=True)
    ff = get_ffmpeg_exe()
    subprocess.run([ff,'-v','error','-n','-i',str(f),'-frames:v','540','-an','-vf','setpts=N/(30*TB),scale=1280:720,setsar=1', '-r','30','-c:v','libx264','-crf','18','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',str(out/(name+'.mp4'))],check=True)
    subprocess.run([ff,'-v','error','-n','-ss','6','-i',str(f),'-vf','scale=640:360,setsar=1','-frames:v','1','-q:v','2',str(out/(name+'.jpg'))],check=True)

if __name__=='__main__':
    import io
    tail = fetch('-8192', 8192)
    with zipfile.ZipFile(io.BytesIO(tail)) as archive:
        base = -archive.infolist()[0].header_offset
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(prepare, clips))
