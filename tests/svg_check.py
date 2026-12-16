import glob, re, xml.etree.ElementTree as ET
bad=0
import sys
for f in sorted(glob.glob(sys.argv[1]+'/*.svg')):
    t=open(f).read(); r=ET.fromstring(t.encode()); ns='{http://www.w3.org/2000/svg}'
    probs=[]
    if r.tag!=ns+'svg': probs.append('root')
    if not re.fullmatch(r'\d+\.\d{3}in', r.get('width','')) or not re.fullmatch(r'\d+\.\d{3}in', r.get('height','')): probs.append('units')
    vb=r.get('viewBox','').split()
    if len(vb)!=4: probs.append('viewBox')
    for el in r.iter():
        tag=el.tag.replace(ns,'')
        if tag not in ('svg','title','g','path'): probs.append('tag '+tag)
        if el.get('transform') or el.get('style') or el.get('class'): probs.append('attr on '+tag)
    paths=r.findall('.//'+ns+'path')
    for p in paths:
        d=p.get('d')
        if not p.get('fill'): probs.append('no fill')
        if re.search(r'nan|inf|undefined',d,re.I): probs.append('NaN')
        if set(re.findall(r'[A-Za-z]',d))-{'M','C','L'}: probs.append('cmds')
        if not d.startswith('M'): probs.append('start')
    # aspect check
    w=float(r.get('width')[:-2]); h=float(r.get('height')[:-2]); aw=float(vb[2])/float(vb[3])
    if abs(w/h-aw)>0.01: probs.append('aspect')
    bad+=bool(probs); print(('OK  ' if not probs else 'BAD ')+f, len(paths),'paths', r.get('width'), r.get('height'), probs[:3])
print('bad', bad)
