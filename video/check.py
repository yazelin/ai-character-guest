"""驗收：畫面有沒有卡格、字幕換句時正在唸哪幾個字。用法：python3 check.py 集數 影片.mp4"""
import json,subprocess,sys
from pathlib import Path
import numpy as np
D=Path(__file__).resolve().parent;ep,mp4=sys.argv[1:];B=D/'build'/ep
if Path(mp4).exists():
    size=subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=width,height','-of','csv=p=0',mp4],capture_output=True,text=True).stdout.strip()
    r=subprocess.run(['ffmpeg','-v','error','-i',mp4,'-an','-vf','scale=320:180,format=gray','-f','rawvideo','-'],capture_output=True).stdout
    d=np.frombuffer(r,np.uint8).reshape(-1,180,320).astype(np.int16);m=np.abs(np.diff(d,axis=0))[:,60:,220:].mean((1,2))>.02;run=best=0
    for v in m:run=0 if v else run+1;best=max(best,run)
    print(f'第 {ep} 集 {len(d)} 格，角色有動 {m.mean():.1%}，最長停格 {best/30:.2f} 秒，畫面 {size}{"" if size=="1920,1080" else "（不對）"}')
T=json.loads((B/'timeline.json').read_text());page='';off=0
for e in T['events']:
    if 'page' in e:page=e['page'];off=e['t']+.35;w=json.loads((B/'page'/f'{page}.words.json').read_text())
    elif e['k']:print(page,e['k'],e['t'],e['line'][:7],'｜',''.join(x['word'] for x in w if x['start']+off>=e['t']-.12)[:8])
