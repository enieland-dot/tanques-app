import json, unicodedata, re, sys
sys.path.insert(0,'.')
from traits import T
cells = json.load(open('cells.json'))
C = {(c[0],c[1]): c for c in cells}
def norm(s): return ''.join(ch for ch in unicodedata.normalize('NFD', s.upper()) if unicodedata.category(ch)!='Mn').strip()

# place definitions: (r,c) -> (group, label)
P = {}
for k,l in {(1,12):'6',(2,12):'5',(10,12):'4',(17,12):'3',(1,16):'6b',(2,16):'5b',(10,16):'4b',(14,16):'4c',(17,16):'2',(17,18):'1'}.items(): P[k]=('camp',l)
for r in range(2,22):
    if (r,31) in C: P[(r,31)]=('vies', C[(r,30)][6])
for r in range(20,40):
    if (r,60) in C: P[(r,60)]=('nau', C[(r,59)][6])
    if (r,61) in C: P[(r,61)]=('nau', C[(r,62)][6])
for r in range(33,57):
    if (r,9) in C and r!=54:
        n = C[(r,11)][6]; P[(r,9)]=('qcross', '7' if n==',' else n)
for k,l in {(28,48):'1',(32,48):'2',(36,48):'3',(40,48):'4',(32,51):'5',(36,51):'6',(40,51):'7a',(42,51):'7b'}.items(): P[k]=('ponis',l)
for k,l in {(54,48):'1',(54,49):'2',(54,51):'4',(54,52):'5',(54,53):'5b',(54,54):'6',(56,45):'7b',(58,45):'7',(58,48):'8',(56,49):'9',(56,50):'10',(56,51):'11',(56,52):'12',(62,53):'13',(59,53):'14'}.items(): P[k]=('sinia',l)
P[(56,39)]=('pati','1'); P[(57,39)]=('pati','2')
for r in range(64,90):
    if (r,10) in C:
        n = C.get((r,15)) or C.get((r+1,15)); P[(r,10)]=('pcross', n[6])
    if (r,7) in C and r!=56:
        P[(r,7)]=('pcross', C[(r,9)][6])
for r in range(74,93):
    if (r,3) in C:
        n = C.get((r,5)); P[(r,3)]=('cross', n[6] if n else '4')
for r in range(82,95):
    if (r,37) in C: P[(r,37)]=('escola', 'A'+C[(r,42)][6])
for r in range(76,95):
    if (r,45) in C and C[(r,45)][7]=='255,255,204':
        n = C.get((r,44)) or C.get((r+1,44)); P[(r,45)]=('escola', 'B'+n[6])

SPLIT = {'BELINDA HORTENSIA KAS SUSA':['BELINDA','HORTENSIA','KAS','SUSA'],
 'LADY EASY MILLEY SALLY MICKEY APPLE CUCA BAMBY':'LADY EASY MILLEY SALLY MICKEY APPLE CUCA BAMBY'.split(),
 'DESEADA BLACKBERRY PALOMA RU':'DESEADA BLACKBERRY PALOMA RU'.split(),
 'NINA SPIRIT':['NINA','SPIRIT'],'JAX KALU FERRARI':['JAX','KALU','FERRARI'],'DILAILA GORETI':['DILAILA','GORETI']}
ALIAS = {'COOLIN DIAMOND':'COOLING DIAMOND','COLLETE':'COLETTE','ROYAL':'ROYAL ROMANTIC','KIKO':'KIKU','DRUMBOY':'DRUM','HALLIFAX':'HALIFAX'}
NICE = {'BOMBON BONITO':'Bombón Bonito','ARIEGE':'Ariège','ZARIEL':'Zariel','FURIA':'Fúria','REMOLI':'Remolí','XAMPU':'Xampú','NUVOL':'Núvol','JAMENA':'Jameña','FALCO':'Falcó','ROVELLO':'Rovelló','BULERIA':'Bulería','NAPOLEON':'Napoleón','CORDOBES':'Cordobés','MEJICO':'Mèjico','DIRECCIO':'Direcció','CHIPIRON':'Chipirón'}
GROUPS = [('camp','Pàdocs Camp','#c9dcae'),('vies','Sector Vies','#f6c9a6'),('nau','Quadres nau','#a9d6e5'),('qcross','Quadres Cross','#a9d6e5'),('ponis','Pàdocs Ponis','#cbbfe0'),('sinia','Pàdocs Sínia','#eab4b4'),('pati','Quadres pati','#f3c4f3'),('pcross','Pàdocs Cross','#a6e0a6'),('cross','Pàdocs Cross west','#a6e0a6'),('escola','Pàdocs Escola','#f3ec9c')]
gname = {g:n for g,n,_ in GROUPS}
def title(s):
    n = norm(s)
    if n in NICE: return NICE[n]
    return ' '.join(w.capitalize() for w in s.lower().split())

horses = {}; order=[]
def hid(n): return re.sub(r'[^a-z0-9]+','-',norm(n).lower()).strip('-')
def addh(raw, pid):
    n = norm(raw); n = ALIAS.get(n, n)
    if n in ('PARIDERA',): return
    i = hid(n)
    if i not in horses: horses[i] = {'id':i,'name':title(n),'locs':[]}; order.append(i)
    if pid not in horses[i]['locs']: horses[i]['locs'].append(pid)

places=[]
for (r,c),(g,l) in P.items():
    cell = C[(r,c)]; txt = cell[6].strip()
    pid = f"{g}-{l}".lower()
    assert pid not in [p['id'] for p in places], pid
    note = 'Paridera' if txt=='PARIDERA' else ''
    places.append({'id':pid,'g':g,'n':l,'x':cell[2],'y':cell[3],'w':cell[4],'h':cell[5],**({'note':note} if note else {})})
    if not txt or txt=='PARIDERA': continue
    names = SPLIT.get(txt) or [s for s in txt.split(',') if s.strip()]
    for nm in names: addh(nm.strip(), pid)

# traits
FIELDS=['sexe','tipus','capa','ext','cara','crin','cos','extra']
unmatched=[]
for line in T.strip().split('\n'):
    parts=line.split('|'); nm=parts[0]; n=ALIAS.get(norm(nm),norm(nm)); i=hid(n)
    t={k:v.strip() for k,v in zip(FIELDS,parts[1:]) if v.strip()}
    if i not in horses:
        horses[i]={'id':i,'name':nm,'locs':[]}; order.append(i); unmatched.append(nm)
    horses[i]['t']=t
    if norm(nm)==norm(horses[i]['name']): horses[i]['name']=nm if any(ord(ch)>127 for ch in nm) else horses[i]['name']

# structures (non-place cells with text or bg)
structs=[]
placekeys=set(P.keys())
headers={(0,12),(1,31),(19,60),(26,48),(32,9),(58,53),(62,10),(54,42)}
skip_small={(55,48),(56,47),(57,47),(56,48),(57,48),(40,53)}
for c in cells:
    k=(c[0],c[1])
    if k in placekeys or k in skip_small: continue
    txt=c[6].strip()
    if re.fullmatch(r'[\d,]+',txt): continue  # numbers handled by labels
    kind='hdr' if k in headers else ('road' if k==(35,36) else ('pista' if 'PISTA' in txt or txt=='CROSS' else 'bld'))
    structs.append({'x':c[2],'y':c[3],'w':c[4],'h':c[5],'t':txt if k not in headers else gname.get({(0,12):'camp',(1,31):'vies',(19,60):'nau',(26,48):'ponis',(32,9):'qcross',(58,53):'sinia',(62,10):'pcross',(54,42):'pati'}[k],txt),'k':kind,'bg':c[7]})
structs += [{'x':262,'y':898,'w':150,'h':142,'t':'Futura potrera ovalada','k':'oval','bg':''},
            {'x':1735,'y':1205,'w':96,'h':96,'t':'Potrera','k':'oval','bg':''},
            {'x':1735,'y':1335,'w':96,'h':96,'t':'Sínia','k':'oval','bg':''}]
data={'W':1990,'H':2200,'groups':[{'id':g,'name':n,'color':col} for g,n,col in GROUPS],'places':places,'structs':structs,'horses':[horses[i] for i in order]}
json.dump(data,open('data.json','w'),ensure_ascii=False)
print(len(places),'places',len(horses),'horses',len(structs),'structs')
print('unmatched traits (no place):',unmatched)
print('multi:',[(h['name'],h['locs']) for h in data['horses'] if len(h['locs'])>1])
print('no traits on map:',len([h for h in data['horses'] if 't' not in h]))
print(sorted(h['name'] for h in data['horses']))

# split likely-different namesakes (non-red cells)
for base, pid, newname in [('cuca','ponis-7b','Cuca (Ponis)'),('estrella','escola-a7','Estrella (Escola)'),('fandango','sinia-7b','Fandango (Sínia)')]:
    h=[x for x in data['horses'] if x['id']==base][0]; h['locs'].remove(pid)
    data['horses'].append({'id':base+'-2','name':newname,'locs':[pid]})
json.dump(data,open('data.json','w'),ensure_ascii=False)
print('final horses',len(data['horses']), 'bytes', len(json.dumps(data,ensure_ascii=False)))
