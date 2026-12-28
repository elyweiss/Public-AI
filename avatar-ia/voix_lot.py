"""Même mécanisme que pub-avatar-video/scripts/voix_clone.py, mais pour un lot de phrases.
usage : voix_lot.py script.json reglages.json extrait.wav dossier debut nombre"""
import difflib,json,os,re,sys,time
import numpy as np,soundfile as sf,torch,torchaudio
import torchaudio.functional as F
from qwen_tts import Qwen3TTSModel
SCR,REG,EXTRAIT,DOSSIER=sys.argv[1:5]; DEBUT,NB=int(sys.argv[5]),int(sys.argv[6]); SR=24000; PRISES=3
S=json.load(open(SCR,encoding='utf-8')); R=json.load(open(REG,encoding='utf-8')); q=R['qwen']; os.makedirs(DOSSIER,exist_ok=True)

moteur=Qwen3TTSModel.from_pretrained(q['modele'],device_map='cpu',dtype=torch.float32)
invite=moteur.create_voice_clone_prompt(ref_audio=EXTRAIT,ref_text=q['transcription'],x_vector_only_mode=False)
timbre=lambda son:moteur.create_voice_clone_prompt(ref_audio=(son,SR),ref_text=None,x_vector_only_mode=True)[0].ref_spk_embedding.flatten().float()
modele_timbre=invite[0].ref_spk_embedding.flatten().float()
ecoute=torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H; oreille=ecoute.get_model().eval(); lettres=ecoute.get_labels(); rang={c:i for i,c in enumerate(lettres)}

def dire(phrase,graine):
    torch.manual_seed(graine); w,sr=moteur.generate_voice_clone(text=phrase,language=R['langue'],voice_clone_prompt=invite)
    a=np.asarray(w[0],dtype=np.float32).reshape(-1)
    if sr!=SR: a=F.resample(torch.from_numpy(a),sr,SR).numpy()
    a=a/max(1e-6,np.abs(a).max()); on=np.where(np.abs(a)>.03)[0]; a=a[max(0,on[0]-480):on[-1]+1900].copy()
    n=min(240,len(a)//2); a[:n]*=np.linspace(0,1,n); a[-n:]*=np.linspace(1,0,n)
    return a*min(.1/np.sqrt((a[np.abs(a)>.02]**2).mean()),.95/np.abs(a).max())   # même force pour toutes les phrases

def mots_minutes(a,mots):
    """Début et fin de chaque mot (s), et part des lettres reconnues."""
    with torch.inference_mode(): e,_=oreille(F.resample(torch.from_numpy(a)[None].float(),SR,ecoute.sample_rate))
    e=torch.log_softmax(e,-1); simples=[re.sub(r"[^A-Z']",'',m.upper()) for m in mots]
    if not all(simples): sys.exit('::error::un mot sans lettres : écrire les nombres en toutes lettres')
    lu=''.join(lettres[i] for i in torch.unique_consecutive(e[0].argmax(-1)).tolist() if i); juste=difflib.SequenceMatcher(None,lu.strip('|'),'|'.join(simples),autojunk=False).ratio()
    cible=torch.tensor([[rang[c] for c in '|'.join(simples)]]); al,sc=F.forced_align(e,cible,blank=0); traces=F.merge_tokens(al[0],sc[0].exp()); pas=len(a)/SR/e.shape[1]; k=0; r=[]
    for m in simples: r.append((traces[k].start*pas,traces[k+len(m)-1].end*pas)); k+=len(m)+1
    return r,juste

for i,(phrase,pause) in list(enumerate(S))[DEBUT:DEBUT+NB]:
    mots=phrase.split(' '); meilleur=None
    for n in range(PRISES):
        t0=time.time(); a=dire(phrase,100*i+n+7); r,juste=mots_minutes(a,mots); proche=float(torch.cosine_similarity(modele_timbre,timbre(a),dim=0)); debit=len(mots)/(len(a)/SR)
        print(f'phrase {i+1}, prise {n+1} : {len(a)/SR:.2f} s, {debit:.1f} mots/s, lettres reconnues {juste:.0%}, ressemblance à la voix {proche:.2f} ({time.time()-t0:.0f} s de calcul)',flush=True)
        note=juste+.5*proche-.3*max(0,1.9-debit)-.3*max(0,debit-4.5)
        if meilleur is None or note>meilleur[0]: meilleur=(note,a,r,juste)
        if juste>=.93 and 1.9<=debit<=4.5: break
    _,a,r,juste=meilleur
    if juste<.75: sys.exit(f'::error::phrase {i+1} : les mots ne sont pas assez nets, relancer le workflow')
    d=[max(0,x-.03) for x,_ in r]; W=[dict(t=m,a=round(d[k],3),b=round(min(d[k+1],r[k][1]+.08) if k+1<len(r) else min(len(a)/SR,r[k][1]+.12),3)) for k,m in enumerate(mots)]
    sf.write(f'{DOSSIER}/{i:04d}.wav',a,SR)
    json.dump(dict(mots=W,pause=pause,duree=len(a)/SR),open(f'{DOSSIER}/{i:04d}.json','w',encoding='utf-8'),ensure_ascii=False)
