"""Efface la personne et la sacoche de la photo prise en salle, puis fabrique les deux décors.
usage : python fond.py photo-salle.png lama.pt dossier-de-sortie"""
import sys,cv2,numpy as np,torch
PHOTO,MODELE,SORTIE=sys.argv[1:4];L=torch.jit.load(MODELE,map_location='cpu').eval()
def lama(im,m):
    h,w=im.shape[:2];H,W_=(h+7)//8*8,(w+7)//8*8
    a=cv2.copyMakeBorder(im,0,H-h,0,W_-w,cv2.BORDER_REFLECT)[...,::-1].copy();b=cv2.copyMakeBorder(m.astype('uint8'),0,H-h,0,W_-w,cv2.BORDER_REFLECT)
    with torch.no_grad(): o=L(torch.from_numpy(a).permute(2,0,1)[None].float()/255,torch.from_numpy(b)[None,None].float())[0].permute(1,2,0).numpy()
    return (o[:h,:w,::-1]*255).clip(0,255).astype('uint8').copy()
def poly(*P,s):
    z=np.zeros(s,'uint8')
    for p in P: cv2.fillPoly(z,[np.array(p,'int32')],1)
    return z>0
dil=lambda m,k:cv2.dilate(m.astype('uint8'),np.ones((k,k)))>0
a=cv2.imread(PHOTO);H,W=a.shape[:2]
sac=poly([(120,370),(180,365),(205,445),(390,460),(395,540),(425,570),(430,665),(560,690),(600,800),(645,870),(600,900),(595,1235),(400,1275),(200,1262),(140,1235),(112,915),(45,890),(28,610),(-5,700),(-5,620),(75,485),(110,490)],s=(H,W))
gars=poly([(600,170),(735,165),(790,90),(820,-5),(1080,-5),(1080,1350),(480,1350),(490,1235),(580,1090),(575,960),(740,870),(765,590),(620,630),(535,605),(540,400)],[(302,150),(330,70),(410,65),(500,110),(505,200),(610,190),(610,240),(495,235),(480,310),(320,315),(300,205)],[(715,215),(900,245),(900,290),(715,260)],s=(H,W))
m=sac|gars
k=.5;b=cv2.resize(a,None,fx=k,fy=k,interpolation=3);mm=dil(cv2.resize(m.astype('uint8'),(b.shape[1],b.shape[0]),interpolation=0)>0,7)
r=lama(b,mm);r=cv2.resize(r,(W,H),interpolation=cv2.INTER_CUBIC)
# décor flou : le grain de l'effacement disparaît, les vraies zones floues restent
m=m|poly([(-5,540),(45,540),(45,720),(-5,720)],s=(H,W));fl=cv2.GaussianBlur(r,(0,0),14);ma=cv2.GaussianBlur(m.astype('f4'),(0,0),12)[...,None];ma=np.clip(ma*2,0,1);b=(a*(1-ma)+fl*ma)
b=cv2.addWeighted(b.astype('f4'),1,b.astype('f4'),0,0)
# montant : on reprend ses bords et ses couleurs hors de la sacoche
Y=np.arange(H);L_=np.interp(Y,[0,1349],[28,166]);M=np.interp(Y,[0,360,1349],[113,146,240]);D=np.interp(Y,[0,440,1349],[279,313,421])
X=np.arange(W);z=b.copy();ref=lambda y0,y1:[np.median(np.stack([np.interp(np.linspace(c0[y]+4,c1[y]-4,80),X,a[y,:,c]) for y in range(y0,y1)]),0) for c0,c1 in((L_,M),(M,D)) for c in range(3)]
h,bas=ref(20,130),ref(1290,1345)
al=np.zeros((H,W),'f4')
for y in range(H):
    p=np.clip(y/1300,0,1);p=p*p*(3-2*p)
    for j,(c0,c1) in enumerate(((L_,M),(M,D))):
        xs=np.arange(int(c0[y]),int(np.ceil(c1[y]))+1);u=(xs-c0[y])/(c1[y]-c0[y])*79
        for c in range(3): z[y,xs,c]=(1-p)*np.interp(u,np.arange(80),h[j*3+c])+p*np.interp(u,np.arange(80),bas[j*3+c])
rng=np.random.default_rng(1);z+=cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype('f4'),(0,0),.8)[...,None]*2
pm=np.zeros((H,W),'uint8');cv2.fillPoly(pm,[np.int32([(L_[0],0),(D[0],0),(D[440],440),(D[-1],H),(L_[-1],H)])],255);pm=cv2.GaussianBlur(pm,(0,0),1)[...,None]/255.
o=b*(1-pm)+z*pm
o=np.clip(o,0,255).astype('uint8')
K=1920/H;big=cv2.resize(o,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC);cv2.imwrite(SORTIE+'/montant.png',big)
q=cv2.resize(np.clip(b,0,255).astype('uint8'),None,fx=.5,fy=.5,interpolation=3);pq=np.zeros(q.shape[:2],bool);pq[:,:165]=1;pq|=dil(poly([(0,0),(160,0),(175,230),(225,675),(0,675)],s=q.shape[:2]),5)
q[:,:165]=q[:,330:165:-1];q=lama(q,pq);b=cv2.resize(q,(W,H),interpolation=cv2.INTER_CUBIC)
s=cv2.resize(cv2.GaussianBlur(np.clip(b,0,255).astype('uint8')[:,322:],(0,0),5),(1080,1920),interpolation=cv2.INTER_CUBIC);cv2.imwrite(SORTIE+'/salle.png',s)
