"""Trouve les réglages MakeHuman du visage à partir des repères mediapipe des photos."""
from corps import *; import json
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
P=np.load('neutre.npz')['P']; C=json.load(open('cams0.json')); n=np.load('neutre_lm.npz'); ph=np.load('photo.npz')
tri=[];
for f in F:
    if max(f)<13380:
        g=list(dict.fromkeys(f)); tri.append(g[:3]); 
        if len(g)==4: tri.append([g[0],g[2],g[3]])
tri=np.array(tri); tri=tri[P[tri][:,:,2].min(1)>.75]
A0,E1,E2=P[tri[:,0]],P[tri[:,1]]-P[tri[:,0]],P[tri[:,2]]-P[tri[:,0]]
def rayon(o,d):
    h=np.cross(d,E2);a=(E1*h).sum(1);ok=abs(a)>1e-14;f=1/np.where(ok,a,1);s=o-A0;u=f*(s*h).sum(1);q=np.cross(s,E1);v=f*(q@d);t=f*(E2*q).sum(1)
    ok&=(u>=0)&(v>=0)&(u+v<=1)&(t>0);
    if not ok.any(): return None
    i=np.where(ok)[0][np.argmin(t[ok])]; N=np.cross(E1[i],E2[i]);N/=np.linalg.norm(N)
    return i,u[i],v[i],abs(N@d)
S={}
for k in ('n0','n1'):
    o,M=np.array(C[k][0]),np.array(C[k][1]);L=n[k]
    for j,(x,y,_) in enumerate(L):
        d=M@np.array([(x-384)/768*36/85,-(y-384)/768*36/85,-1]);d/=np.linalg.norm(d);r=rayon(o,d)
        if r and r[3]>.2 and r[3]>S.get(j,(0,0,0,0))[3]+(.0 if k=='n0' else .25): S[j]=r
J=np.array(sorted(S)); J=np.array([j for j in J if j<468]); print(len(J),'repères'); VI=tri[[S[j][0] for j in J]]; bw=np.array([[1-S[j][1]-S[j][2],S[j][1],S[j][2]] for j in J]); q=np.array([S[j][3] for j in J])
iris=J>=468
# cibles du visage, par paires opposées, symétriques d'abord
ks=[k for k in T if k.split('/')[0] in('cheek','chin','eyebrows','eyes','forehead','head','mouth','nose') and 'age' not in k]
opp=[('decr','incr'),('down','up'),('in','out'),('backward','forward'),('concave','convex'),('compress','uncompress')]
use={}
for k in ks:
    b=k.replace('/r-','/l-')
    if any(s in k for s in('head-trans','head-angle','trans-in','trans-out') ) and 'eye-trans' not in k: continue
    for a,c in opp:
        if b.endswith('-'+a): use.setdefault((b[:-len(a)],a,c),set()).add((k,-1))
        elif b.endswith('-'+c): use.setdefault((b[:-len(c)],a,c),set()).add((k,1))
    if k.split('-')[-1] in('diamond','oval','rectangular','round','square','triangular','invertedtriangular'): use[(k,'','')]={(k,1)}
noms=list(use); Bp=np.zeros((len(noms),2,19158,3),'f4')
for a,k in enumerate(noms):
    for (t,s) in use[k]:
        i,d=cible(t); np.add.at(Bp[a,0 if s<0 else 1],i,d@B.T*.1)
eth=np.zeros((19158,3))
for t,s in (('african',1),('caucasian',-1)):
    i,d=cible(f'macrodetails/{t}-male-young'); np.add.at(eth,i,s*d@B.T*.1)
co=lambda X:(X[VI]*bw[...,None]).sum(1)
p0=co(P);bl=np.stack([[co(Bp[a,s]) for s in(0,1)] for a in range(len(noms))]);et=co(eth);K=len(noms);print(K,'réglages')
ref=p0.mean(0)
vues=['f0','f1','f2'];Y={v:ph[v][J][:,:2] for v in vues}
pv={'f0':1.,'f1':.6,'f2':.6}
def pts(w): x=w[:K]; return p0+np.einsum('a,aij->ij',np.maximum(-x,0),bl[:,0])+np.einsum('a,aij->ij',np.maximum(x,0),bl[:,1])+w[K]*et
def proj(X,c): R=Ro.from_rotvec(c[:3]).as_matrix(); Z=(X-ref)@R.T; per=1/(1+Z[:,1]*c[6]); return np.c_[c[3]+c[5]*Z[:,0]*per,c[4]-c[5]*Z[:,2]*per]
def res(w,reg=.45):
    X=pts(w);r=[]
    for i,v in enumerate(vues): 
        c=w[K+1+7*i:K+8+7*i]; r.append(((proj(X,c)-Y[v])*(q*pv[v])[:,None]/2).ravel())
    return np.concatenate(r+[w[:K]*reg*8,[w[K]*.5]]+[[(w[K+1+7*i+6]-.35)*20] for i in range(3)])
w=np.zeros(K+1+21)
for i,v in enumerate(vues): w[K+1+7*i:K+8+7*i]=[0,0,0 if v=='f0' else -.8,*Y[v].mean(0),95/.15,.35]
lb=np.r_[-np.ones(K),-.5,np.full(21,-np.inf)];ub=-lb
# caméras d'abord
for i,v in enumerate(vues):
    s=slice(K+1+7*i,K+8+7*i)
    r=least_squares(lambda c:np.r_[((proj(p0,c)-Y[v])*q[:,None]).ravel(),(c[6]-.35)*50],w[s]);w[s]=r.x;print(v,np.round(r.x,3),'err px',np.sqrt(2*r.cost/len(J)).round(2))

for tour in range(2):
    r=least_squares(res,w,bounds=(lb,ub),max_nfev=15,x_scale='jac');w=r.x;X=pts(w)
    e=np.max([np.linalg.norm(proj(X,w[K+1+7*i:K+8+7*i])-Y[v],axis=1)*pv[v] for i,v in enumerate(vues)],0); print('écartés',(e>9).sum()); q=q*(e<9)
for i,v in enumerate(vues): e=np.linalg.norm(proj(X,w[K+1+7*i:K+8+7*i])-Y[v],axis=1)[q>0];print(v,'médiane',np.median(e).round(2),'max',e.max().round(2),np.round(w[K+1+7*i:K+8+7*i],3))
print('eth',w[K]);print(sorted([(round(float(x),2),k[0]) for x,k in zip(w,noms) if abs(x)>.25],key=lambda t:-abs(t[0]))[:40])
Q=P+np.einsum('a,aij->ij',np.maximum(-w[:K],0),Bp[:,0])+np.einsum('a,aij->ij',np.maximum(w[:K],0),Bp[:,1])+w[K]*eth
reg={}
for x,k in zip(w,noms):
    for t,s in use[k]:
        if x*s>.01: reg[t]=float(abs(x))
json.dump({'cibles':reg,'eth':float(w[K])},open('visage.json','w'),indent=0)
np.savez('ajuste.npz',P=Q,cam=w[K+1:].reshape(3,7),ref=ref,J=J,VI=VI,bw=bw,q=q,**{v:Y[v] for v in vues})
