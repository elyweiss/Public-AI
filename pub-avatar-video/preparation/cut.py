"""Découpe de la sacoche dans la vidéo, vers out/."""
from plates import *
def cut(n,src,P,trous=(),net=None,agr=2):
    """découpe : polygone tracé à la main, bord affiné par GrabCut dans une bande de 5 px"""
    im=src;h,w=im.shape[:2];p=poly(P);
    for t in trous: p&=~poly(t)
    d=cv2.distanceTransform(p.astype('uint8'),2,5);e=cv2.distanceTransform((~p).astype('uint8'),2,5)
    g=np.where(d>5,cv2.GC_FGD,np.where(e>4,cv2.GC_BGD,np.where(p,cv2.GC_PR_FGD,cv2.GC_PR_BGD))).astype('uint8')
    cv2.grabCut(im,g,None,np.zeros((1,65)),np.zeros((1,65)),3,cv2.GC_INIT_WITH_MASK);m=((g==1)|(g==3))
    m=cv2.GaussianBlur(((m.astype('f4')+p.astype('f4'))/2),(0,0),1.6)>.5   # moyenne du tracé et de GrabCut
    q=[c for c in cv2.findContours(m.astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0]];c=max(q,key=cv2.contourArea);z=np.zeros((h,w),'uint8');cv2.drawContours(z,[c],-1,1,-1);m=m&(z>0)
    x,y,W,H=cv2.boundingRect(m.astype('uint8'));x-=4;y-=4;W+=8;H+=8;x=max(0,x);y=max(0,y);K=2
    # couleur du bord reprise vers l'intérieur, pour qu'aucun liseré du décor ne reste
    er=cv2.erode(m.astype('uint8'),np.ones((5,5)));lab=cv2.distanceTransformWithLabels(1-er,2,5,labelType=cv2.DIST_LABEL_PIXEL)[1];ys,xs=np.nonzero(er);lut=np.zeros((lab.max()+1,3),'uint8');lut[lab[ys,xs]]=im[ys,xs];col=np.where(er[...,None]>0,im,lut[lab])
    c=cv2.resize(col[y:y+H,x:x+W],None,fx=K,fy=K,interpolation=cv2.INTER_LANCZOS4);a=cv2.resize(m[y:y+H,x:x+W].astype('f4'),None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC);a=np.clip((cv2.GaussianBlur(a,(0,0),1.5)-.35)/.45,0,1)
    cv2.imwrite(f'out/{n}.png',np.dstack([c,(a*255).astype('uint8')]));print(n,x,y,c.shape);return np.dstack([c,(a*255).astype('uint8')])
SN=[(398,478),(396,440),(397,410),(398,300),(398,215),(390,185),(391,165),(398,128),(410,122),(411,100),(420,80),(430,66),(445,60),(456,66),(465,50),(475,47),(504,50),(508,58),(506,78),(518,88),(530,97),(551,100),(551,120),(540,122),(560,127),(578,145),(589,175),(594,210),(594,232),(608,236),(617,250),(618,300),(612,320),(613,385),(604,395),(600,398),(594,470),(588,478),(560,482),(525,484),(460,480),(420,480)]
ST=[[(541,142),(560,138),(572,155),(581,185),(581,218),(572,200),(545,196),(535,165)]]
CA=[(466,118),(486,112),(490,135),(496,160),(502,178),(514,176),(520,172),(508,150),(508,133),(520,124),(545,118),(560,103),(577,105),(583,93),(595,95),(600,108),(622,98),(640,106),(642,122),(634,130),(638,145),(634,160),(628,172),(634,188),(632,215),(622,235),(640,262),(660,270),(673,290),(673,320),(668,345),(650,380),(632,400),(615,425),(600,450),(570,473),(535,481),(505,468),(482,447),(488,434),(440,420),(412,402),(395,388),(398,372),(480,190),(478,160),(466,140)]
PO=[(322,516),(318,500),(306,460),(296,400),(292,335),(294,310),(302,290),(305,280),(302,260),(306,235),(310,220),(325,215),(352,208),(385,200),(400,195),(420,196),(435,208),(448,222),(456,235),(450,255),(458,300),(470,330),(478,380),(482,440),(480,480),(476,495),(430,508),(380,515)]
BO=[(525,506),(525,440),(528,410),(533,330),(533,295),(537,270),(535,258),(541,238),(506,238),(505,232),(508,200),(522,195),(524,178),(512,150),(514,134),(540,130),(542,120),(556,118),(564,124),(563,75),(566,38),(612,36),(616,52),(628,70),(650,72),(672,80),(682,95),(688,125),(738,158),(728,181),(705,172),(708,190),(706,330),(700,420),(698,520),(684,528),(660,536),(620,543),(590,541),(560,536),(538,522)]
d=F('det')
def efface(im,p,loc):
    x0,y0,x1,y1=loc;o=im.copy();c=im[y0:y1,x0:x1].copy();m=poly(p)[y0:y1,x0:x1];r=lama(c,m);c[m]=r[m];o[y0:y1,x0:x1]=c;return o
# le pouce posé sur la pochette et les doigts sur le bord du sac sont effacés
po=efface(d,[(343,175),(372,175),(390,212),(386,234),(362,234),(343,200)],(290,150,500,330))
bo=efface(d,[(694,205),(720,205),(730,385),(688,385),(691,300)],(560,190,720,430))
for y in range(212,392): bo[y,689:712]=bo[y+(0 if y>300 else 175) if y<300 else y,683]
for y in range(212,312): po[y,288:305]=po[y,307]
r=[cut('snap',F('snap'),SN,ST),cut('carry',F('carry'),CA),cut('pochette',po,PO),cut('gourde',bo,BO)]
z=np.zeros((1080,2600,3),'uint8');z[:]=(200,90,40);x=10
for q in r:
    h,w=q.shape[:2];a=q[...,3:]/255.;z[10:10+h,x:x+w]=(q[...,:3]*a+z[10:10+h,x:x+w]*(1-a)).astype('uint8');x+=w+20
cv2.imwrite('cut.jpg',z)
