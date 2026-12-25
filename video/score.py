import sys,json,re,difflib
from pypinyin import lazy_pinyin
def py(t):
    t=re.sub(r'(?i)chat\s*g\s*p\s*t','甲',t); t=re.sub(r'(?i)codex|扣得克斯','乙',t); t=re.sub(r'(?i)a\s*i','丙',t)
    return lazy_pinyin(re.sub(r'[^\w]|_','',t))
for l in sys.stdin:
    a,b=json.loads(l); print(round(difflib.SequenceMatcher(None,py(a),py(b),autojunk=False).ratio(),3),flush=True)
