"""Voix clonée (Qwen3-TTS), avec le même modèle et le même extrait que les vidéos géo et comparatives.
usage : python voix_clone.py script.json reglages.json extrait.wav voix.json voix.wav

Chaque phrase est dite trois fois. Une reconnaissance vocale vérifie que tous les mots y sont et donne le
moment exact de chaque mot ; parmi les prises nettes, la plus vivante est gardée (celle dont la hauteur varie le plus).
Le champ "jeu" de reglages.json règle le ton : "hauteur" (0.96 : un peu plus grave et plus lent) et "silence" (secondes entre deux phrases courtes). Le journal ne contient que des mesures, jamais le texte."""
import difflib,json,re,sys,time
import numpy as np,torch,torchaudio
import torchaudio.functional as F
from qwen_tts import Qwen3TTSModel
from bouche import ecrire
SCR,REG,EXTRAIT,MOTS,WAV=sys.argv[1:6]; SR=24000; PRISES=3
S=json.load(open(SCR,encoding='utf-8')); R=json.load(open(REG,encoding='utf-8')); q=R['qwen']; JEU=R.get('jeu',{}); HAUT=JEU.get('hauteur',1.); SILENCE=JEU.get('silence',0.)

moteur=Qwen3TTSModel.from_pretrained(q['modele'],device_map='cpu',dtype=torch.float32)
invite=moteur.create_voice_clone_prompt(ref_audio=EXTRAIT,ref_text=q['transcription'],x_vector_only_mode=False)
timbre=lambda son:moteur.create_voice_clone_prompt(ref_audio=(son,SR),ref_text=None,x_vector_only_mode=True)[0].ref_spk_embedding.flatten().float()
modele_timbre=invite[0].ref_spk_embedding.flatten().float()
ecoute=torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H; oreille=ecoute.get_model().eval(); lettres=ecoute.get_labels(); rang={c:i for i,c in enumerate(lettres)}

def dire(phrase,graine):
    torch.manual_seed(graine); w,sr=moteur.generate_voice_clone(text=phrase,language=R['langue'],voice_clone_prompt=invite)
    a=np.asarray(w[0],dtype=np.float32).reshape(-1)
    if sr!=SR: a=F.resample(torch.from_numpy(a),sr,SR).numpy()
    if HAUT!=1: a=F.resample(torch.from_numpy(a),round(SR*HAUT),SR).numpy()   # comme une bande qui tourne un peu moins vite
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

def vivant(a):
    """Variation de la hauteur de la voix, en demi-tons."""
    h=F.detect_pitch_frequency(torch.from_numpy(a)[None].float(),SR,freq_low=70,freq_high=350)[0].numpy(); e=np.array([np.abs(x).mean() for x in np.array_split(a,len(h))]); h=h[e>.4*e.mean()]
    return float(np.std(12*np.log2(h/np.median(h)))) if len(h)>5 else 0.

def respirer(a,r,mots):
    """Allonge les silences entre deux phrases courtes, pour laisser tomber chaque mot."""
    r=[list(x) for x in r]
    for k in range(len(mots)-1):
        if mots[k][-1] not in '.?!': continue
        x,y=r[k][1],r[k+1][0]; ajout=SILENCE-(y-x)
        if ajout<=.02: continue
        i,j=int(x*SR),max(int(x*SR)+240,int(y*SR)); f=120; e=[np.abs(a[z:z+f]).mean() for z in range(i,j,f)]; c=i+f*int(np.argmin(e)); n=int(ajout*SR); g=min(120,c,len(a)-c)
        b,d=a[:c].copy(),a[c:].copy(); b[-g:]*=np.linspace(1,0,g); d[:g]*=np.linspace(0,1,g); a=np.concatenate([b,np.zeros(n,dtype=a.dtype),d])
        for w in r[k+1:]: w[0]+=ajout; w[1]+=ajout
    return a,r

t=.25; out=[]; tot=np.zeros(SR*90)
for i,(phrase,pause) in enumerate(S):
    mots=phrase.split(' '); meilleur=None
    for n in range(PRISES):
        t0=time.time(); a=dire(phrase,100*i+n+7); r,juste=mots_minutes(a,mots); proche=float(torch.cosine_similarity(modele_timbre,timbre(a),dim=0)); debit=len(mots)/(len(a)/SR); vie=vivant(a)
        print(f'phrase {i+1}, prise {n+1} : {len(a)/SR:.2f} s, {debit:.1f} mots/s, lettres reconnues {juste:.0%}, variation {vie:.1f} demi-tons, ressemblance à la voix {proche:.2f} ({time.time()-t0:.0f} s de calcul)',flush=True)
        note=min(juste,.95)*2+.5*proche+.04*min(vie,5)-.3*max(0,1.5-debit)-.3*max(0,debit-4.)
        if meilleur is None or note>meilleur[0]: meilleur=(note,a,r,juste)
    _,a,r,juste=meilleur
    if juste<.75: sys.exit(f'::error::phrase {i+1} : les mots ne sont pas assez nets, relancer le workflow')
    a,r=respirer(a,r,mots); d=[max(0,x-.03) for x,_ in r]; W=[dict(t=m,a=round(t+d[k],3),b=round(t+(min(d[k+1],r[k][1]+.08) if k+1<len(r) else min(len(a)/SR,r[k][1]+.12)),3)) for k,m in enumerate(mots)]
    n=int(t*SR); tot[n:n+len(a)]+=a; out.append(dict(a=round(t,3),b=round(t+len(a)/SR,3),mots=W)); t+=len(a)/SR+pause
ecrire(out,tot,round(t,2),MOTS,WAV)
