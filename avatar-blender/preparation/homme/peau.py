"""Peau : texture MakeHuman mise au teint des photos, visage projeté depuis les photos (lunettes effacées)."""
from corps import *; import cv2
from scipy.interpolate import RBFInterpolator
from scipy.spatial.transform import Rotation as Ro
z=np.load('ajuste.npz');P=z['P'];ref,J,q=z['ref'],z['J'],z['q'];X=(P[z['VI']]*z['bw'][...,None]).sum(1);N=4096
def proj(X,c): R=Ro.from_rotvec(c[:3]).as_matrix(); Z=(X-ref)@R.T; per=1/(1+Z[:,1]*c[6]); return np.c_[c[3]+c[5]*Z[:,0]*per,c[4]-c[5]*Z[:,2]*per],np.r_[0,-1.,0]@R
def lin(c): c=c.astype('f4')/255; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def srgb(c): c=np.clip(c,0,1); return (np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)*255).round().astype('u1')
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
G=5
def photo(i,ombre):
    im=cv2.imread(('photo-face.jpg','photo-profil.jpg')[i])[190:390,270:470];im=cv2.resize(im,None,fx=G,fy=G,interpolation=cv2.INTER_LANCZOS4);m=np.zeros(im.shape[:2],'u1');ombre(m)
    r=cv2.inpaint(im,m,9,cv2.INPAINT_TELEA);g=np.random.default_rng(1).normal(0,2.2,m.shape);flou=cv2.GaussianBlur(m,(0,0),2)[...,None]/255.
    return lin(r[...,::-1])
pt=lambda x,y,x0:(int((x/5+295-270)*G+ (0)),int((y/5+195-190)*G)) # coords de vis.jpg
def trace(m,ov,li):
    for c,ax in ov: cv2.ellipse(m,c,ax,0,0,360,255,15)
    for a,b,e in li: cv2.line(m,a,b,255,e)
def o0(m): trace(m,(((444,555),(74,65)),((649,558),(73,63))),(((322,532),(375,526),15),((717,515),(785,540),15),((512,514),(580,514),15),((524,560),(520,585),15),((577,560),(580,585),15)))
def o1(m): trace(m,(((398,587),(54,65)),((264,602),(47,67))),(((450,552),(560,549),19),((560,549),(668,546),19),((655,549),(728,554),25),((308,561),(354,553),15),((364,588),(364,612),22)))
I0,I1=photo(0,o0),photo(1,o1)
# triangles de la tête, dans l'espace UV
k=[i for i,f in enumerate(F) if max(f)<13380 and P[f][:,2].min()>.80]
Nv=np.zeros((19158,3));
for f in F[[i for i,f in enumerate(F) if max(f)<13380]]: 
    n=np.cross(P[f[2]]-P[f[0]],P[f[3]]-P[f[1]]);Nv[f]+=n
Nv/=np.linalg.norm(Nv,axis=1,keepdims=True)+1e-12
pos=np.zeros((N,N,3),'f4');nor=np.zeros((N,N,3),'f4');ok=np.zeros((N,N),bool)
for i in k:
    f,u=F[i],UV[FU[i]]*[N,-N]+[0,N]-.5
    for t in ((0,1,2),(0,2,3)):
        a,b,c=u[list(t)];x0,y0=np.floor(np.minimum(np.minimum(a,b),c)).astype(int)-1;x1,y1=np.ceil(np.maximum(np.maximum(a,b),c)).astype(int)+2
        d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(d)<1e-9 or (x1-x0)*(y1-y0)>4e5: continue
        yy,xx=np.mgrid[y0:y1,x0:x1];v=((xx-a[0])*(c[1]-a[1])-(yy-a[1])*(c[0]-a[0]))/d;w=((b[0]-a[0])*(yy-a[1])-(b[1]-a[1])*(xx-a[0]))/d;e=.02
        s=(v>-e)&(w>-e)&(v+w<1+e);B3=np.stack([1-v-w,v,w],-1)[s];g=f[list(t)];pos[yy[s],xx[s]]=B3@P[g];nor[yy[s],xx[s]]=B3@Nv[g];ok[yy[s],xx[s]]=True
yy,xx=np.where(ok);p,n=pos[yy,xx].astype(float),nor[yy,xx].astype(float);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9;print('texels',len(p))
def echant(I,i,p,n):
    c=z['cam'][i];uv,dv=proj(p,c);Y=z[f'f{i}'];s=q>0
    pj=proj(X,c)[0];r=RBFInterpolator(pj[s],(Y-pj)[s],kernel='thin_plate_spline',smoothing=20,neighbors=30)
    gx,gy=np.meshgrid(np.arange(270,470,4),np.arange(190,390,4));gr=r(np.c_[gx.ravel(),gy.ravel()]).reshape(*gx.shape,2)
    from scipy.spatial import cKDTree
    dm=cKDTree(pj[s]).query(np.c_[gx.ravel(),gy.ravel()])[0].reshape(gx.shape);gr=np.clip(gr,-5,5)*np.exp(-(dm/12)**2)[...,None]
    from scipy.ndimage import map_coordinates as mc
    co=[(uv[:,1]-190)/4,(uv[:,0]-270)/4];uv=uv+np.stack([mc(gr[...,a],co,order=1,mode='nearest') for a in(0,1)],1)
    co=[(uv[:,1]-190)*G,(uv[:,0]-270)*G];return np.stack([mc(I[...,a],co,order=1,mode='nearest') for a in range(3)],1),n@dv
c0,f0=echant(I0,0,p,n);mi=p*[-1,1,1];mn=n*[-1,1,1];g=p[:,0]>=0
c1,f1=echant(I1,1,np.where(g[:,None],p,mi),np.where(g[:,None],n,mn))
w0=ss(.45,.8,f0);w1=ss(.3,.6,f1)*ss(.006,.034,abs(p[:,0]))
com=(f0>.6)&(f1>.6)&(abs(p[:,0])>.03)&(p[:,2]<.99);gain=np.median(c0[com],0)/np.median(c1[com],0);print('gain f1',gain);c1=c1*gain
teint=np.median(c0[(f0>.85)&(p[:,2]<.93)],0);print('teint',srgb(teint))
base=cv2.imread(A+'textures/skin_young_caucasian_male.jpg')[...,::-1];base=lin(cv2.resize(base,(N,N),interpolation=cv2.INTER_CUBIC))
# teint du corps : garder les variations, moyenne = photo
tm=np.median(base[yy,xx][(f0>.85)&(p[:,2]<.93)],0);corps=base*(teint/tm);cl=corps/teint;corps=teint*np.clip(cl,.05,3)**np.array([.9,.9,.9])
tete=corps[yy,xx];W=np.maximum(w0,1e-6)+w1*(1-w0);C=(c0*np.maximum(w0,1e-6)[:,None]+c1*(w1*(1-w0))[:,None])/W[:,None];k=np.clip(w0+w1*(1-w0),0,1)
Z=p[:,2];
k=k*ss(.80,.86,Z)*ss(-.8,-.35,n[:,2])           # fondu vers le cou
im=corps.copy();full=np.zeros((N,N,4),'f4');full[yy,xx,:3]=C*k[:,None];full[yy,xx,3]=k
# atténuer l'éclairage déjà présent dans la photo
def gf(a,s): h=cv2.resize(a,(512,512),interpolation=cv2.INTER_AREA);h=cv2.GaussianBlur(h,(0,0),s);return cv2.resize(h,(N,N))
b=gf(full,14);low=b[...,:3]/np.maximum(b[...,3:],1e-3);lum=(low@[.3,.6,.1])[yy,xx];pe=(lum>.05);fac=np.clip((teint@[.3,.6,.1])/np.maximum(lum,1e-3),.7,1.5)**.55
hz=ss(1.005,1.03,Z);fac=1+(fac-1)*(1-hz)
C=C*fac[:,None]
# cuir chevelu : ras et foncé sous les boucles, dégradé vers la nuque
Y=p[:,1];li=np.interp(Y,[-.16,-.10,-.02,.08],[1.040,1.022,.998,.985]);sc=ss(0,.012,Z-li);ar=ss(-.02,.02,Y);nq=ss(-.085,.0,Z-li)*ar
gr=np.random.default_rng(2).random((N//3+2,N//3+2)).repeat(3,0).repeat(3,1)[yy,xx];nu=np.clip(nq*(.75+.5*gr),0,.93);cheveu=np.array([.012,.008,.006]);ka=k*(1-ar)
tete=tete*(1-nu)[:,None]+cheveu*nu[:,None];k=ka*(1-sc)*np.where(Z>li-.03,ss(0,.02,abs(p[:,0])-.015)+(Z<1.024),1).clip(0,1);tete=tete*(1-.94*sc)[:,None]+cheveu*(.94*sc)[:,None]
im[yy,xx]=tete*(1-k)[:,None]+C*k[:,None]
im8=srgb(im);cv2.imwrite('peau.png',im8[...,::-1]);
