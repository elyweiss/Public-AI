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
bruit=lambda D,a,b,k:f(r.standard_normal(int(D*S)),[a,b],'band')*np.exp(-T(D)*k)
claque=lambda t,g:(put(fx,souffle(.3,900,5200,.9),t-.3,g*.3,.2),put(fx,bruit(.09,1800,7000,60),t,g,.2),put(fx,coup(140,.22),t,g,.2),[put(fx,cloche(q,.7),t,g*k,.2) for q,k in((742,.25),(1873,.12),(3120,.07))])
# un coup de tambour profond, façon bande-annonce : corps grave, claquement, queue longue
def tambour(t,g,pan=0): put(fx,coup(44,1.1)*.9,t,g,pan); put(fx,bruit(.5,60,420,9),t,g*.8,pan); put(fx,bruit(.12,900,5200,42),t,g*.35,pan)
# 1. « look down » : trois coups, un par ordre
for k,g in((0,.30),(1,.34),(2,.46)): tambour(m(0,k)-.03,g)
# 2. une affaire par coup, avec son petit bruit : métal, verre, plastique, clés
for k,g,p in((0,.36,-.2),(2,.36,.2),(4,.36,-.2),(6,.42,.2)): put(fx,souffle(.26,500,3600,.8),m(1,k)-.34,.12,p); tambour(m(1,k)-.08,g,p)
put(fx,cloche(620,.9),m(1,0),.09); put(fx,cloche(2350,.4),m(1,2),.05); put(fx,tic(1300,.06),m(1,4)+.02,.22); put(fx,tic(1050,.06),m(1,4)+.1,.18)
for i in range(6): put(fx,cloche(3100+520*(i%3),.25),m(1,6)+.02+i*.045,.035,.2)
# 3. le sol, puis le silence autour de la question
tambour(c[2],.36); put(fx,souffle(.5,300,1800,.6),c[2]-.3,.10)
# 4. la chaussure tombe : souffle, choc, verre qui casse
z=m(3,2)+.06; put(fx,souffle(.42,250,2600,.92),z-.40,.24); tambour(z,.62); put(fx,bruit(.22,2600,12000,20),z,.30)
for i in range(16): put(fx,cloche(2300+r.random()*4200,.3),z+.01+abs(r.normal(0,.09)),.028,r.uniform(-.5,.5))
put(fx,souffle(.45,900,3000,.4),m(3,3)-.1,.10)
# 5. il plaque la sacoche sur le métal
z=c[4]+.41; claque(z,.55); tambour(z,.5); put(fx,cloche(196,1.6),z,.10)
# 6. les aimants, puis la machine
tambour(m(5,0)-.03,.3)
for i in range(6): put(fx,tic(1500+i*160,.05),m(5,2)+.05+i*.06,.18,-.3)
z=m(5,4)-.12; put(fx,souffle(.4,500,3200,.7),z-.26,.13); claque(m(5,5),.3)
# 7. chaque objet file dans la poche
put(fx,souffle(.36,1800,5200,.6),m(6,0)-.05,.12,.1); put(fx,cloche(1319,.8),m(6,0)+.28,.06,.1)
for k in(3,4,5): put(fx,souffle(.4,900,4600,.7),m(6,k)-.05,.15,.2-.1*(k-3)); put(fx,tic(700,.06),m(6,k)+.42,.26,-.2); put(fx,coup(150,.12),m(6,k)+.42,.18,-.2)
put(fx,cloche(1568,.8),m(6,6)+.25,.06,-.1)
# 8. les haltères, puis « it stays »
n=0
while c[7]+.05+n*.475<c[8]-.1: put(fx,coup(80,.13),c[7]+.05+n*.475,.14,(-1)**n*.25); n+=1
claque(m(7,2),.24); put(fx,cloche(1319,.8),m(7,3)+.25,.05,-.2)
# 9. le titre, puis le pouce
tambour(m(8,0)-.03,.5); u=len(d['phrases'][8]['mots'])-1
for i,q in enumerate([1047,1319,1568]): put(fx,cloche(q),m(8,1)+i*.06,.05,-.2+.2*i)
tambour(m(8,u)+.02,.42)
for i,q in enumerate([1047,1319,1568,2093]): put(fx,cloche(q),m(8,u)+.3+i*.07,.06,-.3+.2*i)
# musique : d'abord une nappe sombre et tendue, puis le rythme quand la sacoche se plaque
note=lambda n:440*2**((n-69)/12)
def nappe(ns,t0,D,g=.030):
    t=T(D+.6);x=sum(np.sin(2*np.pi*note(n)*k*t+r.random()*6)*.5**k for n in ns for k in(1,2,3))
    e=np.clip(t/.35,0,1)*np.clip((D+.6-t)/.6,0,1);put(mu,x*e,t0,g,-.15);put(mu,np.roll(x*e,400),t0,g*.87,.35)
def cordes(n,t,g): # ostinato grave, archet court
    q=T(.22);x=sum(np.sin(2*np.pi*note(n)*k*q)/k for k in range(1,9))*np.exp(-q*13)*np.clip(q/.006,0,1);put(mu,x,t,g,-.2);put(mu,x,t+.011,g*.8,.3)
def cuivre(ns,t0,D,g): # grand accord de cuivres qui enfle
    t=T(D);x=sum(np.tanh(2.2*sum(np.sin(2*np.pi*note(n)*(1+dt)*k*t)/k for k in range(1,7))) for n in ns for dt in(-.002,.002));x=f(x,1500,'low',1);e=np.clip(t/.05,0,1)*np.exp(-t*1.1)*np.clip((D-t)/.3,0,1);put(mu,x*e,t0,g)
Z=c[4]+.41
nappe([38,45,50,53],0,m(3,2),.034)
k=0; t=.25
while t<m(3,2)-.45:   # la tension monte jusqu'à la chute de la chaussure
    cordes([38,38,41,38,45,38,41,40][k%8],t,.05+.05*t/m(3,2)); t+=.1875; k+=1
cuivre([26,38,45],m(0,2),1.8,.05); cuivre([26,38,41],c[2],2.2,.05); cuivre([25,37,44],m(3,2)+.06,1.6,.06)
nappe([36,43,48],m(3,3)+.2,max(.3,Z-m(3,3)-.5),.018)
AC=[[38,50,57,62,66],[43,50,55,59,62],[35,50,54,59,62],[33,49,52,57,61]];b=60/112;t=Z;k=0   # ré majeur, 112 à la minute
while t<fin-.4:
    a=AC[(k//4)%4]
    if k%4==0: nappe(a[1:],t,4*b,.022); cuivre([a[0],a[0]+12,a[2]],t,4*b,.030)
    if k%2==0: put(mu,coup(46,.45),t,.34); put(mu,bruit(.3,60,300,14),t,.16)
    else: put(mu,bruit(.2,700,6000,22),t,.20); put(mu,coup(170,.14),t,.10)
    for q in range(4): cordes(a[0]+([0,12,0,7][q] if a[0]<40 else [-12,0,-12,-5][q]),t+q*b/4,.075); put(mu,bruit(.035,6500,14000,110),t+q*b/4,.04 if q%2 else .06,.3)
    t+=b;k+=1
cuivre([26,38,50,54,57],m(8,u)+.02,2.6,.05)
ir=r.standard_normal((int(1.4*S),2))*np.exp(-T(1.4)*4.5)[:,None];ir/=np.sqrt((ir**2).sum(0))
for b,g in((fx,.16),(mu,.3)): b+=np.stack([fftconvolve(b[:,k],ir[:,k])[:N] for k in(0,1)],1)*g
sf.write(TR+'/fx.wav',fx,S,subtype='FLOAT');sf.write(TR+'/mu.wav',mu,S,subtype='FLOAT')
g=(f"[0:a]aresample=48000,highpass=f=65,bass=g=4:f=130:w=0.7,equalizer=f=350:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=0.9:g=3,acompressor=threshold=0.09:ratio=4:attack=6:release=120:makeup=2,aecho=0.9:0.5:23|41:0.10|0.06,loudnorm=I=-15:TP=-2:LRA=7,aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{fin},asplit[v][k];[2:a]volume=1.0,afade=t=out:st={fin-1.3}:d=1.3[m];"
   f"[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=300[mb];[1:a]volume=.9[f];[v][f][mb]amix=3:duration=first:normalize=0,alimiter=limit=.9:level=false,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000")
subprocess.run(['ffmpeg','-v','error','-y','-i',voix,'-i',TR+'/fx.wav','-i',TR+'/mu.wav','-filter_complex',g,'-t',str(fin),out],check=True)
