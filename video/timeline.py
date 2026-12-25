"""整頁配音 → 時間表：每頁幾秒開始、每句字幕幾秒換、整集聲音、每格嘴型音量。用法：python3 timeline.py 集數"""
import difflib,json,re,subprocess,sys,wave
from pathlib import Path
import numpy as np
from pypinyin import lazy_pinyin
D=Path(__file__).resolve().parent;ep=sys.argv[1];B=D/'build'/ep;SR=48000;FPS=30
def load(p):
    w=wave.open(str(p));x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768
    if w.getnchannels()>1:x=x.reshape(-1,w.getnchannels()).mean(1)
    n=round(len(x)*SR/w.getframerate());return np.interp(np.linspace(0,len(x)-1,n),np.arange(len(x)),x).astype(np.float32)
def py(t):return lazy_pinyin(re.sub(r'[^\w]|_','',t.replace('ChatGPT','CGPT')))
def words(p):
    c=p.with_suffix('.words.json')
    if not c.exists() or c.stat().st_mtime<p.stat().st_mtime:c.write_text(subprocess.run(['node',str(D/'words.mjs'),str(p)],capture_output=True,text=True,check=True).stdout)
    return json.loads(c.read_text())
def cuts(x,ls,p):
    """每句從哪一秒開始：稿子的讀音對到聽寫的逐字時間，再貼齊旁邊的停頓"""
    h=480;e=np.array([np.sqrt((x[i:i+h]**2).mean()) for i in range(0,len(x)-h,h)]);quiet=e<max(.004,np.percentile(e,95)*.06)
    runs=[];i=0
    while i<len(quiet):
        j=i
        while j<len(quiet) and quiet[j]:j+=1
        if j-i>=6 and j<len(quiet):runs.append((j/100,(j-i)/100))
        i=max(j,i+1)
    heard=[(s,w['start']+(w['end']-w['start'])*k/max(1,len(q))) for w in words(p) for q in [py(w['word'])] for k,s in enumerate(q)]
    want=[(s,k) for k,l in enumerate(ls) for s in py(l)];m=difflib.SequenceMatcher(None,[a for a,_ in want],[a for a,_ in heard],autojunk=False);at={}
    for a,b,n in m.get_matching_blocks():
        for q in range(n):at[a+q]=heard[b+q][1]
    out=[0.];rate=len(x)/SR/len(want)
    for k in range(1,len(ls)):
        # 聽寫偶爾把句首的字時間標早，所以拿前四個字一起估，取偏晚的
        first=next(i for i,(_,n) in enumerate(want) if n==k);near=sorted(at,key=lambda i:abs(i-first-1.5))[:4];g=float(np.percentile([at[i]+(first-i)*rate for i in near],75))
        # 聽寫的時間會差幾分之一秒；句子之間停得比逗號久，所以附近停最久的優先
        near=[r for r in runs if abs(r[0]-g)<1.2 and r[0]>out[-1]+.4];out.append(round((max(near,key=lambda r:min(r[1],.6)-abs(r[0]-g)*.4)[0] if near else g)-.05,3))
    return out
t=.1;ev=[];mix=[];cues=[];talk=[]
for id,ls in json.loads((D/f'ep/{ep}.json').read_text()):
    x=load(B/'page'/f'{id}.wav');at=t+.35;c=cuts(x,ls,B/'page'/f'{id}.wav');end=at+len(x)/SR
    ev.append(dict(t=round(t,3),page=id));mix.append((at,x));talk.append((at,end))
    for i,(s,l) in enumerate(zip(c,ls)):
        ev.append(dict(t=round(at+s,3),line=l,k=i));cues.append([at+s,at+c[i+1] if i+1<len(ls) else end,l])
    t=end+.5
total=t+2.2;y=np.zeros(int(total*SR),np.float32)
for at,x in mix:i=int(at*SR);y[i:i+len(x)]+=x
level=[]
for f in range(int(total*FPS)):
    i=int(f/FPS*SR);s=y[max(0,i-512):i+512];level.append(round(min(1,float(np.sqrt((s**2).mean()))*5),3))
w=wave.open(str(B/'voice.wav'),'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes((np.clip(y,-1,1)*32767).astype(np.int16).tobytes());w.close()
(B/'timeline.json').write_text(json.dumps(dict(total=round(total,3),events=ev,talk=talk,level=level),ensure_ascii=False));(B/'cues.json').write_text(json.dumps(cues,ensure_ascii=False))
print(ep,round(total,1),'秒',[(e.get('line') or e['page'],e['t']) for e in ev[:9]])
