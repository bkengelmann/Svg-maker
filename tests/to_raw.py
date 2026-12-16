import sys, struct
from PIL import Image
for p in sys.argv[1:]:
    im=Image.open(p).convert('RGBA'); w,h=im.size
    open(p.rsplit('.',1)[0]+'.rgba','wb').write(struct.pack('<II',w,h)+im.tobytes())
