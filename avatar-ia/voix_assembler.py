"""Recolle les phrases dans l'ordre de leur numéro. usage : voix_assembler.py dossier voix.wav voix.json"""
import glob,json,sys,numpy as np,soundfile as sf
dossier,wav,sortie=sys.argv[1:]; SR=24000; t=.25; son=[np.zeros(int(t*SR))]; phrases=[]
for f in sorted(glob.glob(dossier+'/*.json')):
    d=json.load(open(f,encoding='utf-8')); a,_=sf.read(f[:-4]+'wav')
    phrases.append(dict(a=round(t,3),b=round(t+d['duree'],3),mots=[dict(t=m['t'],a=round(t+m['a'],3),b=round(t+m['b'],3)) for m in d['mots']]))
    pause=np.zeros(int(d['pause']*SR)); son+=[a,pause]; t+=(len(a)+len(pause))/SR
sf.write(wav,np.concatenate(son),SR)
json.dump(dict(phrases=phrases,fin=round(t,2)),open(sortie,'w',encoding='utf-8'),ensure_ascii=False)
