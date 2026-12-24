# Voix (Kokoro, anglais américain). Les durées de chaque son sont lues dans le modèle : le minutage des mots est exact.
# usage : python voix.py script.json voix.json voix.wav dossier-du-modele
import re,json,sys,numpy as np,soundfile as sf,onnx,onnxruntime as ort,os
from kokoro_onnx import Kokoro
SCR,MOTS,WAV,MOD=sys.argv[1:5]
if not os.path.exists(MOD+'/kd.onnx'):
    m=onnx.load(MOD+'/k.onnx'); m.graph.output.append(onnx.helper.make_empty_tensor_value_info('/encoder/Clip_output_0')); onnx.save(m,MOD+'/kd.onnx')
k=Kokoro(MOD+'/k.onnx',MOD+'/v.bin'); ses=ort.InferenceSession(MOD+'/kd.onnx')
S=json.load(open(SCR,encoding='utf-8'))
voix=k.get_voice_style('am_michael'); t=.25; out=[]; tot=np.zeros(24000*80); V=1.0
for i,(s,gap) in enumerate(S):
    p=k.tokenizer.phonemize(s,'en-us').strip()
    ids=k.tokenizer.tokenize(p); assert len(ids)==len(p),(p,len(ids),len(p))
    a,d=ses.run(None,{'tokens':[[0,*ids,0]],'style':np.array(voix[len(ids)],dtype=np.float32).reshape(1,-1),'speed':np.array([V],dtype=np.float32)})
    a=a.squeeze(); d=d.squeeze(); sr=24000; c=np.concatenate([[0],np.cumsum(d)])*len(a)/d.sum()/sr   # c[j+1] = début du son j
    on=np.where(np.abs(a)>.015)[0]; x0=max(0,on[0]-240)/sr; x1=min(len(a),on[-1]+1600)/sr
    # un mot = une suite de sons entre deux espaces
    mots=[];j=0
    for w in re.finditer(r'\S+',p):
        lettres=[q for q in range(w.start(),w.end()) if p[q] not in '.,?!:;']
        if lettres: mots.append((c[lettres[0]+1],c[lettres[-1]+2],w.group()))
    disp=re.sub(r' ([?:!])','\u00a0\\1',s).split(' ')
    if len(disp)!=len(mots): print(f'::error::phrase {i+1} : {len(disp)} mots écrits, {len(mots)} mots prononcés (écrire les nombres et sigles en toutes lettres)'); sys.exit(1)
    W=[dict(t=u,a=round(float(t+m[0]-x0),3),b=round(float(t+m[1]-x0),3)) for u,m in zip(disp,mots)]
    y=a[int(x0*sr):int(x1*sr)]; n=int(t*sr); tot[n:n+len(y)]+=y; out.append(dict(a=round(t,3),b=round(t+len(y)/sr,3),mots=W)); t+=len(y)/sr+gap
fin=round(t,2)
# ouverture de la bouche, une valeur par image : l'énergie de la voix entre 200 et 3000 Hz
v=np.fft.rfft(tot); fq=np.fft.rfftfreq(len(tot),1/24000); v[(fq<200)|(fq>3000)]=0; v=np.fft.irfft(v,len(tot))**2
en=np.array([np.sqrt(v[max(0,int((i/30-.02)*24000)):int((i/30+.03)*24000)].mean()) for i in range(round(fin*30))]); en=np.clip(en/np.percentile(en[en>1e-3],85),0,1)**.8
bouche=[round(float(x),2) for x in np.convolve(np.pad(en,1),[.2,.6,.2],'valid')]
json.dump(dict(phrases=out,fin=fin,bouche=bouche),open(MOTS,'w',encoding='utf-8'),ensure_ascii=False); print('fin',fin)
sf.write(WAV,tot[:int(fin*24000)],24000)
