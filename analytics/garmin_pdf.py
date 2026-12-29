"""Scheda Garmin BET CORE. Uso: python3 analytics/garmin_pdf.py uscita.pdf < scheda.json"""
import json,sys,io
from pathlib import Path
from PIL import Image
from fontTools.ttLib import TTFont as Font
from reportlab.pdfbase import pdfmetrics as fm
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
root=Path(__file__).resolve().parents[1]
for name,file in zip('rbi',['Inter_400Regular','Inter_700Bold','BarlowCondensed_700Bold_Italic']):
    font=Font(root/'fonts'/(file+'.woff'))
    font.flavor=None
    buf=io.BytesIO()
    font.save(buf)
    buf.seek(0)
    fm.registerFont(TTFont(name,buf))
d=json.load(sys.stdin)
W,H=600,850
c=Canvas(sys.argv[1],pagesize=(W,H))
c.setTitle('Garmin Bet | '+d['date'])
gold,white,muted,blue,line='#FFDB7E','#F5F9FF','#BFCEE0','#10253C','#2C465F'
def panel(x,y,w,h,color=blue,r=10):
    c.setFillColor(color)
    c.roundRect(x,H-y-h,w,h,r,fill=1,stroke=0)
def txt(x,y,s,size=11,font='r',color=white,align='left',width=None):
    if width:
        size=min(size,width/fm.stringWidth(s,font,1))
        if size<8: raise ValueError('Accorcia la riga '+s)
    c.setFillColor(color)
    c.setFont(font,size)
    {'left':c.drawString,'center':c.drawCentredString,'right':c.drawRightString}[align](x,H-y,s)
scelta=d.get("scelta")
pagine=3 if scelta and len(d["cards"])>2 else 2

def rubrica(s,y):
    from datetime import datetime
    from zoneinfo import ZoneInfo
    from math import pi,cos,sin
    from reportlab.lib.utils import simpleSplit
    def ora(t):
        return datetime.fromisoformat(t).astimezone(ZoneInfo("Europe/Rome"))
    n=s["stelle"]
    if n not in range(4): raise ValueError("Stelle non valide")
    righe=simpleSplit(s["motivo"],"r",11,520)
    if n:righe+=simpleSplit("Rischio · "+s["rischio"],"r",11,520)
    if len(righe)>4:raise ValueError("Sintetizzare motivazione e rischio")
    panel(25,y,550,146)
    txt(39,y+22,"LA SCELTA DI GARMIN",17,"i",gold)
    txt(560,y+22,"SIMULAZIONE",10,"b",muted,"right")
    for j in range(3 if n else 0):
        star=c.beginPath()
        for k in range(10):
            ang=pi/2+k*pi/5
            r=8 if k%2==0 else 3.6
            (star.moveTo if k==0 else star.lineTo)(199+21*j+r*cos(ang),H-y-16+r*sin(ang))
        star.close()
        c.setStrokeColor(gold)
        c.setFillColor(gold)
        c.drawPath(star,fill=int(j<n),stroke=1)
    if n:
        q=format(s["quota"],".2f").replace(".",",")
        txt(39,y+46,f"{ora(s['kickoff']):%H:%M}   {s['gara']}   /   {s['mercato']}   @ {q}",13,"b",width=520)
        txt(39,y+64,f"{s['book']}   ·   {ora(s['rilevata']):%d/%m %H:%M}   ·   F2 {s['f2']}   ·   {s['verdetto']}",11,"b",gold,width=520)
    else:txt(39,y+46,"Nessuna scelta",13,"b")
    for j,riga in enumerate(righe):txt(39,y+83+j*15,riga,11,"r",white)

def head(i,title):
    panel(0,0,W,H,'#041323',0)
    c.drawImage(ImageReader(Image.open(root/'stadium.webp')),0,H-148,W,200)
    c.setFillColorRGB(.01,.06,.12,alpha=.52)
    c.rect(0,H-148,W,148,fill=1,stroke=0)
    c.setFillAlpha(1)
    c.drawImage(str(root/'icon-192.png'),22,H-52,36,36,mask='auto')
    txt(66,41,'BET CORE',22,'i')
    txt(574,38,d['date'].upper(),11,'b',gold,'right')
    txt(26,88,title.upper(),37,'i',width=548)
    txt(27,113,d['subtitle'],11,'b',white,width=546)
    panel(25,132,550,2,gold,0)
    panel(25,807,550,1,line,0)
    txt(25,831,'GARMIN BET  /  '+d['version'],15,'i',gold)
    txt(300,830,'MODELLI SPERIMENTALI',9,'b',muted,'center')
    txt(574,830,f'{i}  /  {pagine}',11,'b',white,'right')
def notes(lines,y,step):
    for k,s in enumerate(lines):
        txt(26,y+step*k,s,10,'r',muted,width=547)
if len(d['rows'])>18 or len(d['cards'])>3 or len(d['notes'])>5 or len(d['sources'])>7:
    raise ValueError('Capienza della scheda superata')
head(1,d['title'])
panel(25,149,550,63)
for i,(k,v) in enumerate(zip(['SISTEMA','RADDOPPIO','ESPOSIZIONE'],d['summary'])):
    x=117+i*183
    txt(x,170,k,10,'b',muted,'center')
    txt(x,197,v,20,'b',gold if i<2 else white,'center',165)
    if i:panel(x-92,161,1,39,line,0)
txt(26,243,d['section'].upper(),22,'i',gold)
notes(d['intro'],262,14)
if scelta:
    if len(d['intro'])>2:raise ValueError('Sintetizzare introduzione')
    rubrica(scelta,289)
for i,card in enumerate(d['cards']):
    if scelta and i==2:
        c.showPage()
        head(2,'Altre gare')
    y=(150 if i==2 else 444+i*126) if scelta else 289+i*126
    panel(25,y,550,117)
    txt(39,y+24,card['time'],12,'b',gold)
    txt(90,y+24,card['match'],14,'b',width=353)
    txt(560,y+24,card['market'],15,'b',gold,'right',110)
    for j,(k,v) in enumerate(zip(['Modello','Quota indicativa','Soglia'],card['values'])):
        x=39+j*181
        txt(x,y+47,k,10,'r',muted)
        txt(x+151,y+47,v,12,'b',white,'right')
    panel(39,y+56,521,1,line,0)
    if len(card['notes'])>3: raise ValueError('Massimo tre note per gara')
    for j,s in enumerate(card['notes']):
        txt(39,y+73+j*16,s,10.5,'r',muted,width=520)
base=302 if pagine==3 else (704 if scelta else 696)
txt(26,base,'COME LEGGERE IL CONFRONTO',20,'i',gold)
notes(d['notes'],base+22,17)
c.showPage()
head(pagine,d['list_title'])
txt(26,165,'PROBABILITÀ IN PERCENTUALE  /  90 MINUTI',18,'i',gold)
txt(26,184,'Elo e Dixon-Coles elaborano separatamente gli stessi risultati storici.',11,'r',muted)
panel(24,199,552,43,blue,6)
txt(32,226,'ORA  /  PARTITA',10,'b',white)
xs=[239,281,323,366,408,450,501,551]
for x,k in zip([281,408,526],['ELO','DIXON-COLES','GOL  /  DC']):
    txt(x,215,k,10,'b',gold,'center')
for x,k in zip(xs,['1','X','2','1','X','2','GG','O 2,5']):
    txt(x,233,k,10,'b',white,'center')
for i,(time,match,*values) in enumerate(d['rows']):
    if len(values)!=8: raise ValueError(match)
    y=244+i*22
    if i%2==0:panel(24,y,552,22,'#0D2137',2)
    txt(31,y+15,time,9,'b',muted)
    txt(66,y+15,match,10,'b',width=149)
    for j,(x,v) in enumerate(zip(xs,values)):
        top=j<6 and v==max(values[j//3*3:j//3*3+3],key=lambda t:float(t.replace(',','.')))
        txt(x,y+15,v,10.5,'b' if top else 'r',gold if top else white,'center')
for x in [218,344,473]:panel(x,206,1,434,line,0)
txt(26,662,'In oro il segno più probabile di ciascun modello. GG significa che segnano entrambe.',10,'b',gold,width=546)
txt(26,679,'O 2,5 indica almeno tre gol. Per Under 2,5 sottrai a 100 la percentuale di O 2,5.',10,'r',muted)
notes(d['sources'],701,15)
c.showPage()
c.save()
