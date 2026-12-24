"""Gera src/core/font.json (contornos achatados) a partir da DejaVu Sans Bold (licença livre Bitstream Vera/DejaVu)."""
import json,sys
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
f=TTFont(sys.argv[1]); cm=f.getBestCmap(); gs=f.getGlyphSet(); upm=f['head'].unitsPerEm
cps=[*range(0x20,0x7f),*range(0xa1,0x180),*range(0x386,0x3cf),*range(0x400,0x460),0x2013,0x2014,0x2018,0x2019,0x201c,0x201d,0x2022,0x20ac,0x2122]
out={}
S=1000/upm
for cp in cps:
    if cp not in cm: continue
    g=cm[cp]; pen=DecomposingRecordingPen(gs); gs[g].draw(pen); cs=[];cur=[]
    for op,a in pen.value:
        if op=='moveTo': cur=[a[0]]
        elif op=='lineTo': cur.append(a[0])
        elif op=='qCurveTo':
            pts=list(a); p0=cur[-1]
            if pts[-1] is None:
                pts=pts[:-1]; s=((pts[-1][0]+pts[0][0])/2,(pts[-1][1]+pts[0][1])/2); cur=[s]; p0=s; pts.append(s)
            for i in range(len(pts)-1):
                c=pts[i]; e=pts[i+1] if i==len(pts)-2 else ((pts[i][0]+pts[i+1][0])/2,(pts[i][1]+pts[i+1][1])/2)
                for k in (1,2,3,4):
                    t=k/4; cur.append(((1-t)**2*p0[0]+2*t*(1-t)*c[0]+t*t*e[0],(1-t)**2*p0[1]+2*t*(1-t)*c[1]+t*t*e[1]))
                p0=e
        elif op in('closePath','endPath'):
            q=[]
            for p in cur:
                r=(round(p[0]*S),round(p[1]*S))
                if not q or q[-1]!=r: q.append(r)
            if len(q)>1 and q[0]==q[-1]: q.pop()
            if len(q)>2: cs.append([v for p in q for v in p])
    out[chr(cp)]=[round(gs[g].width*S),cs]
json.dump({"name":"DejaVu Sans Bold","unitsPerEm":1000,"capHeight":729,"glyphs":out},open(sys.argv[2],'w'),ensure_ascii=False,separators=(',',':'))
print(len(out))
