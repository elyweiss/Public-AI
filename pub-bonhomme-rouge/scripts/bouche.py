"""Écrit voix.json et voix.wav, le format commun aux deux voix (synthèse et clonée)."""
import json,numpy as np,soundfile as sf
def ecrire(phrases,tot,fin,mots,wav):
    # ouverture de la bouche, une valeur par image : l'énergie de la voix entre 200 et 3000 Hz
    v=np.fft.rfft(tot); fq=np.fft.rfftfreq(len(tot),1/24000); v[(fq<200)|(fq>3000)]=0; v=np.fft.irfft(v,len(tot))**2
    en=np.array([np.sqrt(v[max(0,int((i/30-.02)*24000)):int((i/30+.03)*24000)].mean()) for i in range(round(fin*30))]); en=np.clip(en/np.percentile(en[en>1e-3],85),0,1)**.8
    bouche=[round(float(x),2) for x in np.convolve(np.pad(en,1),[.2,.6,.2],'valid')]
    json.dump(dict(phrases=phrases,fin=fin,bouche=bouche),open(mots,'w',encoding='utf-8'),ensure_ascii=False); print('fin',fin)
    sf.write(wav,tot[:int(fin*24000)],24000)
