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
red='#FF777D'
def above70(value):
    return float(value.strip().removesuffix('%').replace(',','.'))>70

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
    txt(574,830,f'{i}  /  2',11,'b',white,'right')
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
txt(574,242,'In rosso le stime oltre il 70%',10,'b',red,'right',215)
notes(d['intro'],262,14)
for i,card in enumerate(d['cards']):
    y=289+i*126
    panel(25,y,550,117)
    high=above70(card['values'][0])
    if high:
        panel(25,y+9,4,99,red,2)
        panel(131,y+31,66,21,'#AC233B',6)
    txt(39,y+24,card['time'],12,'b',gold)
    txt(90,y+24,card['match'],14,'b',red if high else white,width=353)
    txt(560,y+24,card['market'],15,'b',gold,'right',110)
    for j,(k,v) in enumerate(zip(['Modello','Quota indicativa','Soglia'],card['values'])):
        x=39+j*181
        txt(x,y+47,k,10,'r',muted)
        txt(x+151,y+47,v,12,'b',white,'right')
    panel(39,y+56,521,1,line,0)
    if len(card['notes'])>3: raise ValueError('Massimo tre note per gara')
    for j,s in enumerate(card['notes']):
        txt(39,y+73+j*16,s,10.5,'r',muted,width=520)
txt(26,696,'COME LEGGERE IL CONFRONTO',20,'i',gold)
notes(d['notes'],718,17)
c.showPage()
head(2,d['list_title'])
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
    high=any(map(above70,values))
    if high:
        panel(24,y+1,552,20,'#311D30',3)
        panel(24,y+1,3,20,red,1)
    txt(31,y+15,time,9,'b',muted)
    txt(66,y+15,match,10,'b',red if high else white,width=149)
    for j,(x,v) in enumerate(zip(xs,values)):
        top=j<6 and v==max(values[j//3*3:j//3*3+3],key=lambda t:float(t.replace(',','.')))
        if above70(v):
            panel(x-18,y+2,36,18,'#BA2038',5)
            txt(x,y+15,v,10.5,'b','#FFFFFF','center')
        else:
            txt(x,y+15,v,10.5,'b' if top else 'r',gold if top else white,'center')
for x in [218,344,473]:panel(x,206,1,434,line,0)
txt(26,662,'Rosso   Stima oltre il 70%',10,'b',red)
txt(221,662,'Oro   Segno 1X2 più probabile fino al 70%',10,'b',gold)

txt(26,679,'GG = segnano entrambe. O 2,5 = almeno tre gol. Under 2,5 = 100% meno la stima di O 2,5.',10,'r',muted)
notes(d['sources'],701,15)
c.showPage()
c.save()
