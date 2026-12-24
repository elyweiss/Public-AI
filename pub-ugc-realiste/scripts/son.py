"""Ambiance de salle, bruits d'objets et rythme discret, synthétisés et calés sur les plans. Aucun fichier tiers.
usage : python son.py voix.json voix.wav son.wav"""
import json,os,subprocess,sys,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,fftconvolve
S=48000; src,voix,out=sys.argv[1:4]; TR=os.path.dirname(os.path.abspath(out)); d=json.load(open(src)); P=d['phrases']; fin=d['fin']; N=int(fin*S); r=np.random.default_rng(5)
m=lambda p,k:P[p]['mots'][k]['a']; T=lambda s:np.arange(int(s*S))/S
f=lambda x,q,k,o=2:sosfilt(butter(o,q,k,fs=S,output='sos'),x)
fx=np.zeros((N,2)); mu=np.zeros((N,2))
def put(b,x,t,g,pan=0):
    n=max(0,int(t*S)); x=x[:max(0,N-n)]; b[n:n+len(x),0]+=x*g*np.cos((pan+1)*np.pi/4)*1.414; b[n:n+len(x),1]+=x*g*np.sin((pan+1)*np.pi/4)*1.414
bruit=lambda D,a,b,k:f(r.standard_normal(int(D*S)),[a,b],'band')*np.exp(-T(D)*k)
coup=lambda q,D:np.sin(2*np.pi*np.cumsum(q*(1+1.6*np.exp(-T(D)*40)))/S)*np.exp(-T(D)*12)
# barre et disques en acier : partiels non harmoniques
acier=lambda q,D,k:sum(a*np.sin(2*np.pi*q*h*T(D)+r.random()*6)*np.exp(-T(D)*k*(1+.5*i)) for i,(h,a) in enumerate([(1,.6),(2.76,.4),(5.4,.25),(8.93,.12)]))
def frottement(D):
    t=T(D)/D; return f(r.standard_normal(len(t)),[700,5200],'band',1)*np.sin(np.pi*t)**1.5*(1+.5*np.sin(2*np.pi*23*t*D))
# salle : souffle de ventilation, plus quelques disques qui tintent au loin
for c in(0,1): fx[:,c]+=f(r.standard_normal(N),[90,900],'band',1)*.012
for t in np.arange(.9,fin-1,2.3): put(fx,acier(r.uniform(420,760),.8,9),t+r.uniform(-.5,.5),.010,r.uniform(-.8,.8)); put(fx,coup(75,.2),t+r.uniform(-.2,.2),.02,r.uniform(-.8,.8))
# objets au sol : un petit choc par objet
put(fx,acier(610,.5,14),m(0,1),.05); put(fx,bruit(.06,900,5000,80),m(0,3),.09); put(fx,bruit(.05,1500,7000,95),m(0,5),.07)
for i in range(5): put(fx,acier(2600+430*(i%3),.18,24),m(0,8)+i*.045,.028,.2)
# le sac arrive, puis le clac de l'aimant sur le montant (même instant que CLAC dans Film.tsx)
z=P[2]['b']+.3; put(fx,frottement(.42),z-.40,.10,.4)
put(fx,bruit(.05,1600,9000,110),z,.75); put(fx,coup(165,.16),z,.60); put(fx,acier(388,.9,8),z,.20); put(fx,acier(1210,.4,16),z+.004,.10); put(fx,bruit(.03,2200,9000,140),z+.055,.28)
# tissu et poches
put(fx,frottement(.5),m(3,0),.035); put(fx,frottement(.45),m(4,0),.045); put(fx,acier(700,.4,15),m(4,2),.03)
def fermeture(t,D=.42):
    u=T(D); dents=(np.sin(2*np.pi*(85+90*u/D)*u)>.55).astype(float); put(fx,f(r.standard_normal(len(u)),[2200,8500],'band')*dents*np.sin(np.pi*u/D)**.6,t,.10)
fermeture(m(4,7)+.05)
for k in range(3): # les répétitions derrière
    t=P[5]['a']+.3+1.5*k
    if t<P[5]['b']+.2: put(fx,acier(520,.5,13),t,.022,.6)
put(fx,bruit(.05,1200,5000,100),m(6,6),.05)
# rythme discret à partir du clac
note=lambda n:440*2**((n-69)/12); b=60/96; t=z; k=0; AC=[(45,[57,60,64]),(41,[57,60,65]),(48,[55,60,64]),(43,[55,59,62])]
while t<fin-.5:
    g,a=AC[(k//4)%4]
    if k%4==0:
        q=T(4*b+.3); e=np.clip(q/.08,0,1)*np.clip((4*b+.3-q)/.3,0,1)
        for i,n in enumerate(a): put(mu,f(np.sin(2*np.pi*note(n)*q)+.3*np.sin(4*np.pi*note(n)*q+1),1800,'low',1)*e,t,.030,(i-1)*.5)
    if k%2==0: put(mu,coup(52,.35),t,.20); q=T(b*1.6); put(mu,np.sin(2*np.pi*note(g-12)*q)*np.exp(-q*3)*np.clip(q/.01,0,1),t,.12)
    else: put(mu,bruit(.14,900,6000,30),t,.07)
    for h in(0,.5): put(mu,bruit(.03,7000,14000,120),t+h*b,.035,.3)
    t+=b; k+=1
ir=r.standard_normal((int(.9*S),2))*np.exp(-T(.9)*7)[:,None]; ir/=np.sqrt((ir**2).sum(0)); fx+=np.stack([fftconvolve(fx[:,c],ir[:,c])[:N] for c in(0,1)],1)*.14
sf.write(TR+'/fx.wav',fx,S,subtype='FLOAT'); sf.write(TR+'/mu.wav',mu,S,subtype='FLOAT')
# voix : prise de son proche, façon micro de téléphone, à peine un peu de salle
g=(f"[0:a]aresample=48000,highpass=f=85,equalizer=f=300:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=0.9:g=2.5,acompressor=threshold=0.1:ratio=3:attack=6:release=120:makeup=2,aecho=0.9:0.5:17|29:0.07|0.04,loudnorm=I=-15:TP=-2:LRA=7,aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{fin},asplit[v][k];[2:a]afade=t=out:st={fin-1.2}:d=1.2[m];"
   f"[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=300[mb];[v][1:a][mb]amix=3:duration=first:normalize=0,alimiter=limit=.9:level=false,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000")
subprocess.run(['ffmpeg','-v','error','-y','-i',voix,'-i',TR+'/fx.wav','-i',TR+'/mu.wav','-filter_complex',g,'-t',str(fin),out],check=True)
