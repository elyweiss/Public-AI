"""Découpe la sacoche grise dans les photos du produit et dessine l'haltère.
usage : python coupes.py dossier-des-photos dossier-de-sortie"""
import sys
import cv2,numpy as np
from scipy.ndimage import distance_transform_edt as edt
L=lambda n:cv2.imread(sys.argv[1]+'/'+n)
def poly(s,*P):
    z=np.zeros(s,'uint8')
    for p in P: cv2.fillPoly(z,[np.array(p,'int32')],1)
    return z>0
def coupe(im,P,trous=(),K=1.5,bande=4,gc=True,fixe=(),rond=1.2):
    """tracé à la main, bord affiné par GrabCut ; fixe : zones où le tracé reste tel quel"""
    h,w=im.shape[:2];p=poly((h,w),*P)
    for t in trous:p&=~poly((h,w),t)
    m=p
    if gc:
        d,e=edt(p),edt(~p);g=np.where(d>bande,1,np.where(e>bande,0,np.where(p,3,2))).astype('uint8')
        cv2.grabCut(im,g,None,np.zeros((1,65)),np.zeros((1,65)),4,cv2.GC_INIT_WITH_MASK);m=(g==1)|(g==3)
        for f in fixe: z=poly((h,w),f);m=np.where(z,p,m)
    m=cv2.GaussianBlur((m.astype('f4')*.65+p*.35),(0,0),rond)>.5
    n,l,st,_=cv2.connectedComponentsWithStats(m.astype('uint8'));m=l==1+st[1:,4].argmax()
    er=cv2.erode(m.astype('uint8'),np.ones((5,5)))>0;i=edt(~er,return_distances=False,return_indices=True);col=np.where(m[...,None]&er[...,None],im,im[i[0],i[1]])
    x,y,W,H=cv2.boundingRect(m.astype('uint8'));x=max(0,x-3);y=max(0,y-3);W+=6;H+=6
    c=cv2.resize(col[y:y+H,x:x+W],None,fx=K,fy=K,interpolation=cv2.INTER_LANCZOS4);a=cv2.resize(m[y:y+H,x:x+W].astype('f4'),(c.shape[1],c.shape[0]),interpolation=cv2.INTER_CUBIC)
    a=np.clip((cv2.GaussianBlur(a,(0,0),1.3)-.35)/.5,0,1);return np.dstack([c,(a*255).astype('uint8')]),(x,y)
CORDON=[(125,512),(100,496),(80,496),(55,525),(30,570),(12,612),(0,632),(0,668),(16,672),(30,697),(30,672),(22,645),(42,610),(60,575),(85,532),(108,512),(122,525)]
S1=[(149,380),(172,374),(194,452),(212,458),(217,463),(270,462),(330,465),(362,472),(378,482),(383,500),(385,545),(400,556),(414,575),(418,600),(421,640),(419,668),(470,676),(515,690),(545,712),(557,745),(561,792),(571,794),(577,830),(583,870),(585,950),(585,1225),(578,1232),(480,1248),(400,1260),(345,1258),(290,1248),(215,1250),(170,1240),(150,1222),(138,1180),(131,1080),(127,1000),(122,905),(100,902),(70,885),(55,850),(48,780),(42,680),(38,610),(42,590),(60,572),(100,559),(96,540),(104,530),(118,520),(116,500),(122,490),(140,478),(145,465),(158,458),(176,455)]
PO=[(118,520),(122,497),(135,488),(160,470),(200,447),(260,441),(330,447),(400,458),(455,468),(469,485),(470,560),(468,640),(478,690),(474,720),(464,745),(460,985),(445,1005),(400,1035),(378,1046),(355,1045),(280,1033),(200,1020),(130,1002),(112,980),(106,940),(98,860),(92,780),(86,690),(84,622),(108,612),(118,600)]
C3=[(100,230),(130,227),(200,225),(245,228),(258,234),(265,250),(263,306),(265,345),(265,430),(264,560),(264,590),(255,603),(240,614),(200,623),(150,625),(115,616),(100,604),(92,590),(86,575),(86,480),(86,350),(66,345),(62,330),(62,305),(80,306),(82,280),(64,262),(61,250),(72,243),(82,240)]
if __name__=='__main__':
    O=sys.argv[2]+'/'
    a=L('photo-salle.png');q,o=coupe(a,[S1,CORDON]);cv2.imwrite(O+'sac.png',q);print('sac',o,q.shape)
    b=L('photo-grise.png')
    q,o=coupe(b,[PO],gc=False,rond=3);q[...,:3]=(q[...,:3]*np.array([.76,.77,.76])).astype('uint8');cv2.imwrite(O+'pochette.png',q);print('po',o,q.shape)
    c=L('photo-detachable.jpg').astype('f4')
    # le modèle vert passe en gris, comme la sacoche des autres photos : tissu, doublure noire, cordon vert
    q,o=coupe(c.astype('uint8'),[C3],K=3,gc=False,rond=1.6);x,y=o;f=q[...,:3].astype('f4')/255;lum=f@np.array([.114,.587,.299],'f4');h,w=lum.shape;yy=np.arange(h)[:,None]/3+y;xx=np.arange(w)[None]/3+x
    hsv=cv2.cvtColor(q[...,:3],cv2.COLOR_BGR2HSV);n=np.repeat(lum[...,None],3,2)*np.array([1.0,.99,.985])*.74
    dou=cv2.GaussianBlur(((yy<306)&(xx>82)&~((xx<95)&(lum<.4))).astype('f4'),(0,0),1.5)[...,None]
    n=n*(1-dou)+dou*(.06+.32*np.clip((cv2.GaussianBlur(lum,(0,0),2)-.6)/.35,0,1)**1.5+.04)[...,None]
    t=np.random.default_rng(2).normal(0,1,(h,w)).astype('f4');n+=cv2.GaussianBlur(t,(0,0),.9)[...,None]*.02
    cv2.imwrite(O+'porte-gourde.png',np.dstack([np.clip(n*255,0,255).astype('uint8'),q[...,3]]));print('pg',o,q.shape)
    # haltère, tenu à la verticale dans la main
    h,w=520,190;y,x=np.mgrid[0:h,0:w].astype('f4');u=(x-95)/95;cy=lambda r:np.clip(1-(np.abs(x-95)/r)**2,0,1)**.5;z=np.zeros((h,w,4),'f4')
    m=np.abs(x-95)<19;z[m]=np.stack([90+150*np.exp(-((x-86)/6)**2)+60*cy(19)]*3+[np.full((h,w),255.)],-1)[m]
    for c in(80,440):
        for r,dy in((66,78),(88,58)): m=(np.abs(x-95)<r)&(np.abs(y-c)<dy);l=26+34*np.exp(-((x-60)/22)**2)+10*cy(r)+6*np.random.default_rng(5).normal(0,1,(h,w));l+=26*np.exp(-((np.abs(y-c)-dy+4)/3)**2);z[m]=np.stack([l*1.04,l,l*.98,np.full((h,w),255.)],-1)[m]
    cv2.imwrite(O+'haltere.png',cv2.GaussianBlur(np.clip(z,0,255),(0,0),1).astype('uint8'))
