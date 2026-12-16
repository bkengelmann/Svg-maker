import math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter
random.seed(4); out='samples/'
def font(sz):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf']:
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()
# 1 logo: text + heart, antialiased
im=Image.new('RGB',(1200,600),'white'); d=ImageDraw.Draw(im)
d.text((90,170),'HOME',fill='black',font=font(260))
cx,cy,s=1000,300,9
pts=[(cx+s*16*math.sin(t)**3, cy-s*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))) for t in [i/200*2*math.pi for i in range(200)]]
d.polygon(pts,fill='black'); d.ellipse((cx-40,cy-60,cx+10,cy-10),fill='white')
im=im.resize((600,300),Image.LANCZOS).resize((1200,600),Image.BICUBIC); im.save(out+'logo.png')
# 2 silhouette photo-ish: gradient bg + noise, dark cat
w,h=1000,1000; im=Image.new('RGB',(w,h)); px=im.load()
for y in range(h):
    for x in range(w):
        n=random.randint(-10,10); px[x,y]=(150+y//12+n,190+n,225-y//20+n)
d=ImageDraw.Draw(im); col=(52,34,28)
d.ellipse((300,450,720,880),fill=col); d.ellipse((380,230,620,470),fill=col)
d.polygon([(395,300),(420,160),(500,250)],fill=col); d.polygon([(605,300),(580,160),(500,250)],fill=col)
d.line([(700,800),(840,760),(880,600),(840,520)],fill=col,width=38,joint='curve')
d.ellipse((450,320,480,350),fill=(200,190,60)); d.ellipse((520,320,550,350),fill=(200,190,60))
im=im.filter(ImageFilter.GaussianBlur(1.2)); im.save(out+'silhouette.jpg',quality=70)
# 3 line drawing: thin strokes
im=Image.new('RGB',(1000,800),'white'); d=ImageDraw.Draw(im)
d.ellipse((100,100,500,500),outline='black',width=4)
star=[(750+260*math.cos(-math.pi/2+i*math.pi/5)*(1 if i%2==0 else .45),400+260*math.sin(-math.pi/2+i*math.pi/5)*(1 if i%2==0 else .45)) for i in range(10)]
d.line(star+[star[0]],fill='black',width=5,joint='curve')
for i in range(6): d.line([(120,600+i*25),(480,600+i*25+random.randint(-5,5))],fill=(60,60,60),width=3)
im=im.filter(ImageFilter.GaussianBlur(0.8)); im.save(out+'lineart.png')
# 4 photo-ish flower, multicolour
w,h=900,900; im=Image.new('RGB',(w,h)); px=im.load()
for y in range(h):
    for x in range(w):
        n=random.randint(-8,8); px[x,y]=(120+n,170+y//10+n,230+n)
d=ImageDraw.Draw(im)
d.rectangle((435,450,465,900),fill=(40,120,50)); d.ellipse((470,600,640,680),fill=(50,140,60)); d.ellipse((260,650,430,730),fill=(50,140,60))
for i in range(8):
    a=i*math.pi/4; x,y=450+150*math.cos(a),380+150*math.sin(a); d.ellipse((x-85,y-85,x+85,y+85),fill=(230,90,140))
d.ellipse((370,300,530,460),fill=(250,205,40))
im=im.filter(ImageFilter.GaussianBlur(2)); px=im.load()
for y in range(0,h,1):
    for x in range(0,w,3):
        r,g,b=px[x,y]; n=random.randint(-12,12); px[x,y]=(max(0,min(255,r+n)),max(0,min(255,g+n)),max(0,min(255,b+n)))
im.save(out+'photo.jpg',quality=75)
# 5 transparent png sticker
im=Image.new('RGBA',(800,800),(0,0,0,0)); d=ImageDraw.Draw(im)
d.rounded_rectangle((100,200,700,600),radius=80,fill=(30,90,200,255)); d.text((170,300),'CUT',fill=(255,255,255,255),font=font(200))
im.save(out+'sticker.png')
print('ok')
# 6 mascot logo: blue outline, yellow fill, white details inside (eye, teeth,
# a white gap between outline and fill) and a mouth open to the background
im=Image.new('RGB',(1000,900),'white'); d=ImageDraw.Draw(im)
blue=(32,96,160); yel=(224,196,40)
d.polygon([(200,700),(300,300),(520,120),(820,150),(880,420),(760,760),(420,820)],fill=blue)
d.polygon([(260,680),(350,330),(530,170),(780,200),(830,420),(720,720),(430,770)],fill='white')   # white gap ring
d.polygon([(290,660),(370,350),(540,200),(760,225),(800,420),(700,700),(440,745)],fill=yel)
d.ellipse((560,300,680,400),fill=blue); d.ellipse((575,312,665,388),fill='white'); d.ellipse((610,330,650,370),fill=blue)  # eye
d.polygon([(330,560),(520,520),(500,600),(360,620)],fill=blue); d.polygon([(350,575),(500,545),(485,590),(370,605)],fill='white')  # teeth
d.polygon([(0,430),(330,470),(320,520),(0,520)],fill='white')   # mouth open to the outside
d.ellipse((900,800,930,830),fill=blue)
im=im.filter(ImageFilter.GaussianBlur(0.9)); im.save(out+'mascot.jpg',quality=80)
