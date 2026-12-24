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
# 2. le téléphone lui échappe, tombe au sol, puis la chaussure le casse
put(fx,souffle(.4,2400,600,.8),m(1,1),.10,-.3); z=m(1,3)-.1; put(fx,bruit(.12,900,5200,60),z,.42,0); put(fx,coup(130,.15),z,.26,0)
z=m(1,5)+.06; put(fx,souffle(.42,250,2600,.92),z-.40,.24); put(fx,coup(58,.5),z,.55); put(fx,bruit(.22,2600,12000,20),z,.30)
for i in range(16): put(fx,cloche(2300+r.random()*4200,.3),z+.01+abs(r.normal(0,.09)),.028,r.uniform(-.5,.5))
# 3. la sacoche apparaît, puis chaque objet file dans la poche
for i,q in enumerate([1047,1319,1568]): put(fx,cloche(q),c[2]+.2+i*.08,.05,.2)
for i in range(3): t=m(2,3)-.1+i*.28; put(fx,souffle(.4,900,4600,.7),t,.15,.2-.1*i); put(fx,tic(700,.06),t+.52,.26,.1); put(fx,coup(150,.12),t+.52,.18,.1)
# 4. deux cercles tracés, puis une note
for q,n in((m(3,1),1319),(m(3,4),1568)): put(fx,souffle(.36,1800,5200,.6),q-.05,.12,.1); put(fx,cloche(n,.8),q+.33,.06,.1)
# 5. la sacoche claque sur le montant, puis les haltères
z=c[4]+.41; put(fx,bruit(.09,1800,7000,60),z,.4,-.3); put(fx,coup(140,.22),z,.42,-.3)
for q,g in((742,.10),(1873,.05),(3120,.03)): put(fx,cloche(q,.7),z,g,-.3)
n=0
while m(4,5)-.07+n*.475<c[5]-.1: put(fx,coup(80,.13),m(4,5)-.07+n*.475,.14,(-1)**n*.25); n+=1
# 6. deux pressions qui claquent
q=m(5,4)
for e in(0,.07): put(fx,tic(2300,.05),q+e,.42,.2); put(fx,coup(210,.09),q+e,.16,.2)
put(fx,souffle(.4,700,2600,.4),q+.08,.09,0)
# 7. les pas et les oiseaux
for n in range(9):
    t=c[6]+n*.526
    if t<c[7]-.05: put(fx,coup(70,.14),t,.2,(-1)**n*.15); put(fx,bruit(.07,500,2400,60),t,.09,(-1)**n*.15)
for t,q in((.3,3200),(.42,3700),(1.3,3500),(1.42,3000),(1.54,3600)): put(fx,np.sin(2*np.pi*np.cumsum(q+500*np.sin(2*np.pi*14*T(.09)))/S)*np.sin(np.pi*T(.09)/.09)**2,c[6]+t,.018,.6)
# 8. une note par couleur, puis le titre et le pouce
put(fx,cloche(1047),c[7]+.15,.06,-.4); put(fx,cloche(1319),m(7,2),.06,.4)
for i,q in enumerate([1047,1319,1568,2093]): put(fx,cloche(q),m(7,6)+.4+i*.07,.06,-.3+.2*i)
# musique : nappe et piano doux, mineur puis majeur
note=lambda n:440*2**((n-69)/12)
def nappe(ns,t0,D):
    t=T(D+.6);x=sum(np.sin(2*np.pi*note(n)*k*t+r.random()*6)*.5**k for n in ns for k in(1,2,3))
    e=np.clip(t/.35,0,1)*np.clip((D+.6-t)/.6,0,1);put(mu,x*e,t0,.030,-.15);put(mu,np.roll(x*e,400),t0,.026,.35)
def piano(n,t,g=.07,p=0): D=1.6;q=T(D);put(mu,sum(np.sin(2*np.pi*note(n)*h*q)*a*np.exp(-q*k) for h,a,k in[(1,1,2.6),(2,.35,4),(3,.12,6)])*np.clip(q/.004,0,1),t,g,p)
basse=lambda n,t,D=.3:put(mu,(np.sin(2*np.pi*note(n)*T(D))+.3*np.sin(4*np.pi*note(n)*T(D)))*np.exp(-T(D)*5)*np.clip(T(D)/.005,0,1),t,.13)
P=[(0,c[1],[45,57,60,64,67]),(c[1],c[2],[41,53,57,60,64])]
for a,b,ns in P:
    nappe(ns,a,b-a);h=ns[2:];k=0;t=a+.02
    while t<b-.1: piano(h[[0,1,2,1][k%4]%len(h)]+12*(k%4==2),t,.05,(-1)**k*.25);k+=1;t+=.42
# dès que la sacoche arrive : rythme régulier, 120 à la minute, en majeur
AC=[[48,60,64,67],[43,55,59,62],[45,57,60,64],[41,53,57,60]];b=.5;t=c[2];k=0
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
