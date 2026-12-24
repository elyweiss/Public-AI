"""Musique et bruitages synthétisés, calés sur les plans. Aucun fichier tiers."""
import json,os,subprocess,sys,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,fftconvolve
S=48000; src,voix,out=sys.argv[1:4]; TR=os.path.dirname(os.path.abspath(out)); d=json.load(open(src)); fin=d['fin']; N=int(fin*S); r=np.random.default_rng(3)
c=[0]+[p['a']-.12 for p in d['phrases'][1:]]; m=lambda p,k:d['phrases'][p]['mots'][k]['a']
fx=np.zeros((N,2)); mu=np.zeros((N,2)); T=lambda s:np.arange(int(s*S))/S
f=lambda x,q,k,o=2:sosfilt(butter(o,q,k,fs=S,output='sos'),x)
def put(b,x,t,g,pan=0):
    n=max(0,int(t*S)); x=x[:max(0,N-n)]; b[n:n+len(x),0]+=x*g*np.cos((pan+1)*np.pi/4)*1.414; b[n:n+len(x),1]+=x*g*np.sin((pan+1)*np.pi/4)*1.414
def souffle(D,a,b,p=.55):
    t=T(D);x=r.standard_normal(len(t));o=0
    for i in range(17):
        q=a*(b/a)**(i/16);o=o+f(x,[q*.7,min(q*1.5,20000)],'band',1)*np.clip(1-abs(t/D*16-i),0,1)
    u=t/D;return o*np.where(u<p,(u/p)**2,((1-u)/(1-p))**1.8)
coup=lambda q,D=.4:np.sin(2*np.pi*np.cumsum(q*(1+2*np.exp(-T(D)*38)))/S)*np.exp(-T(D)*9)
tic=lambda q,D=.05:(np.sin(2*np.pi*q*T(D))*.4+f(r.standard_normal(int(D*S)),[1500,6500],'band'))*np.exp(-T(D)*170)
cloche=lambda q,D=1.3:sum(a*np.sin(2*np.pi*q*h*T(D))*np.exp(-T(D)*k) for h,a,k in[(1,.6,4),(2,.25,6),(3.01,.1,9)])
for i,t in enumerate(c[1:]): put(fx,souffle(.45,500,3200,.6),t-.24,.13); put(fx,coup(52,.5),t,.16)
bruit=lambda D,a,b,k:f(r.standard_normal(int(D*S)),[a,b],'band')*np.exp(-T(D)*k)
claque=lambda t,g:(put(fx,souffle(.3,900,5200,.9),t-.3,g*.3,.2),put(fx,bruit(.09,1800,7000,60),t,g,.2),put(fx,coup(140,.22),t,g,.2),[put(fx,cloche(q,.7),t,g*k,.2) for q,k in((742,.25),(1873,.12),(3120,.07))])
# 1. l'aimant se pose sur le métal, puis la sacoche en gros plan
claque(.48,.42); put(fx,souffle(.3,700,3200,.6),1.42,.10)
# 2. les dix aimants, puis la machine
for i in range(5): put(fx,tic(1500+i*160,.05),m(1,0)+.12+i*.07,.16,-.3)
put(fx,cloche(1319),m(1,0)+.14,.05); claque(m(1,3)-.1,.22)
# 3. deux cercles tracés, chacun suivi d'une note
for q,n in((m(2,1),1319),(m(2,5),1568)): put(fx,souffle(.36,1800,5200,.6),q-.05,.12,.1); put(fx,cloche(n,.8),q+.3,.06,.1)
# 4. la poche s'ouvre, la main prend le téléphone
put(fx,souffle(.4,1200,4200,.4),m(3,1),.09,.2); put(fx,souffle(.3,600,2800,.6),m(3,4)-.2,.10)
# 5. le badge
put(fx,coup(210,.12),m(4,5),.16); put(fx,cloche(1568),m(4,5),.07)
# 6. la pochette se détache : deux pressions
for e in(0,.09): put(fx,tic(2300,.05),m(5,4)+e,.36,.2); put(fx,coup(210,.09),m(5,4)+e,.14,.2)
# 7. les pas
for n in range(5):
    t=c[6]+.2+n*.526
    if t<c[7]-.05: put(fx,coup(70,.14),t,.18,(-1)**n*.15); put(fx,bruit(.07,500,2400,60),t,.08,(-1)**n*.15)
# 8. le titre, puis le pouce
for i,q in enumerate([1047,1319,1568]): put(fx,cloche(q),m(7,1)+i*.06,.05,-.2+.2*i)
for i,q in enumerate([1047,1319,1568,2093]): put(fx,cloche(q),m(7,7)+.35+i*.07,.06,-.3+.2*i)
# musique : nappe et piano doux, mineur puis majeur
note=lambda n:440*2**((n-69)/12)
def nappe(ns,t0,D):
    t=T(D+.6);x=sum(np.sin(2*np.pi*note(n)*k*t+r.random()*6)*.5**k for n in ns for k in(1,2,3))
    e=np.clip(t/.35,0,1)*np.clip((D+.6-t)/.6,0,1);put(mu,x*e,t0,.030,-.15);put(mu,np.roll(x*e,400),t0,.026,.35)
def piano(n,t,g=.07,p=0): D=1.6;q=T(D);put(mu,sum(np.sin(2*np.pi*note(n)*h*q)*a*np.exp(-q*k) for h,a,k in[(1,1,2.6),(2,.35,4),(3,.12,6)])*np.clip(q/.004,0,1),t,g,p)
basse=lambda n,t,D=.3:put(mu,(np.sin(2*np.pi*note(n)*T(D))+.3*np.sin(4*np.pi*note(n)*T(D)))*np.exp(-T(D)*5)*np.clip(T(D)/.005,0,1),t,.13)
# rythme régulier dès la première image, 120 à la minute, en majeur
AC=[[48,60,64,67],[43,55,59,62],[45,57,60,64],[41,53,57,60]];b=.5;t=.0;k=0
while t<fin-.1:
    a=AC[(k//4)%4]
    if k%4==0: nappe(a[1:],t,2.0)
    put(mu,coup(50,.32),t,.26);basse(a[0]-12 if a[0]>45 else a[0],t);basse(a[0],t+b*.75,.2)
    if k%2: put(mu,bruit(.13,1100,6500,32),t,.10)
    for q in(0,.25): put(mu,bruit(.04,6500,14000,110),t+q,.05,.3)
    for q,n in((0,1),(.25,2),(.375,3)): piano(a[n]+12,t+q,.045,(-1)**n*.3)
    t+=b;k+=1
ir=r.standard_normal((int(1.4*S),2))*np.exp(-T(1.4)*4.5)[:,None];ir/=np.sqrt((ir**2).sum(0))
for b,g in((fx,.16),(mu,.3)): b+=np.stack([fftconvolve(b[:,k],ir[:,k])[:N] for k in(0,1)],1)*g
sf.write(TR+'/fx.wav',fx,S,subtype='FLOAT');sf.write(TR+'/mu.wav',mu,S,subtype='FLOAT')
g=(f"[0:a]loudnorm=I=-16:TP=-2:LRA=11,aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{fin},asplit[v][k];[2:a]volume=1.0,afade=t=out:st={fin-1.3}:d=1.3[m];"
   f"[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=300[mb];[1:a]volume=.9[f];[v][f][mb]amix=3:duration=first:normalize=0,alimiter=limit=.9:level=false,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000")
subprocess.run(['ffmpeg','-v','error','-y','-i',voix,'-i',TR+'/fx.wav','-i',TR+'/mu.wav','-filter_complex',g,'-t',str(fin),out],check=True)
