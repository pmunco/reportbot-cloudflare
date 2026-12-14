"""Generate the public-safe feature list and PDF with Python 3 and ReportLab."""
import json
from pathlib import Path
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import reportlab
fonts = Path(reportlab.__file__).parent/'fonts'
pdfmetrics.registerFont(TTFont('Regular',str(fonts/'Vera.ttf')))
pdfmetrics.registerFont(TTFont('Bold',str(fonts/'VeraBd.ttf')))
from reportlab.lib.utils import simpleSplit

base = Path(__file__).resolve().parents[1]
folder = base/'docs'
features = json.loads((folder/'features.json').read_text(encoding='utf-8'))
version = json.loads((base/'package.json').read_text(encoding='utf-8'))['version']
if version.endswith('.0'):
    version = version[:-2]
ranks = [('bugs','Bugs','#AF3945'),('high','High','#A04419'),('medium','Medium','#1E5B9A'),('low','Low','#516172')]
md = ['# ReportBot v'+version+' roadmap','','## Current features','']
def entries(rows):
    for name, body in rows:
        md.append(f'- **{name}** — {body}')
    md.append('')
entries(features['current'])
md+=['## Upcoming features','']
for key, label, _ in ranks:
    if features[key]:
        md+=['### '+label+(' priority' if key!='bugs' else ''),'']
        entries(features[key])
(folder/'ROADMAP.md').write_text('\n'.join(md),encoding='utf-8')
pdf=canvas.Canvas(str(folder/'ROADMAP.pdf'),pagesize=A4,invariant=1)
pdf.setTitle('ReportBot '+version+' | Feature roadmap')
pdf.setAuthor('Strenger Lehrer')
w,h=A4
navy='#142F43'
green='#007567'
muted='#3C5466'
line='#D3E1E3'
def text(x,y,s,size=11,color=navy,bold=False,right=False):
    pdf.setFillColor(HexColor(color))
    pdf.setFont('Bold' if bold else 'Regular',size)
    (pdf.drawRightString if right else pdf.drawString)(x,h-y,s)
def rule(y,x=38):
    pdf.setLineWidth(.55)
    pdf.setStrokeColor(HexColor(line))
    pdf.line(x,h-y,w-38,h-y)
def header(title,page):
    pdf.setFillColor(HexColor(green))
    pdf.roundRect(38,h-46,20,20,5,fill=1,stroke=0)
    for i, length in enumerate([10,8,5]):
        pdf.setFillColor(HexColor('#FFFFFF'))
        pdf.rect(43,h-33-i*4,length,1.3,fill=1,stroke=0)
    text(66,40,'REPORTBOT    /    STRENGER LEHRER',10,navy,True)
    text(w-38,40,'V'+version,10,green,True,True)
    text(38,88,title,29,navy,True)
    rule(798)
    text(38,817,'FEATURE ROADMAP',9,muted,True)
    text(w-38,817,f'{page:02d}   /   02',9,muted,True,True)
def para(x,y,s,width,size,leading):
    for ln in simpleSplit(s,'Regular',size,width):
        text(x,y,ln,size,muted)
        y+=leading
    return y
header('Current features',1)
for i,(title,body) in enumerate(features['current']):
    y=112+i*75
    rule(y)
    text(38,y+24,f'{i+1:02d}',11,green,True)
    text(75,y+24,title,14,navy,True)
    end=para(75,y+41,body,w-120,10.4,13.4)
    assert end<y+78,title
pdf.showPage()
header('Upcoming features',2)
rows=[(key,label,c,title,body) for key,label,c in ranks for title,body in features[key]]
y=114
for i,(key,label,c,title,body) in enumerate(rows):
    rule(y)
    if i==0 or rows[i-1][0]!=key:
        text(38,y+16,label.upper(),10,c,True)
    text(112,y+16,title,11.0,navy,True)
    y2=para(112,y+30,body,w-152,10.2,12.9)
    y=max(y2-2,y+39)
assert y<=795, y
pdf.showPage()
pdf.save()
