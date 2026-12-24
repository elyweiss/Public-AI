"""Découpe le bras de l'image modèle et le place dans le repère de avatar/face.png.
usage : python bras.py modele.png bras-telephone.png bras-prise.png doigts.png
Sortie : coin haut gauche au point (-90, 380) de face.png, 2 pixels par unité de face.png."""
import sys,cv2,numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt as edt
MOD,TEL,PRISE,DOIGTS=sys.argv[1:5]
X0,Y0,X1,Y1,E=-90,380,470,1180,2          # zone couverte, en unités de face.png
CONTOUR=np.array([(47,217),(50,200),(52,180),(53,160),(55,146),(62,137),(72,134),(100,138),(130,143),(142,146),(149,152),(153,162),(151,180),(150,200),(148,222),(147,240),(152,239),(158,239),(163,244),(164,252),(162,268),(160,277),(154,290),(150,302),(149,320),(146,335),(138,350),(130,360),(119,377),(118,400),(118,420),(121,437),(124,441),(127,436),(140,418),(153,402),(151,396),(150,391),(156,386),(155,370),(157,345),(163,325),(175,303),(192,283),(212,267),(240,256),(262,249),(273,243),(273,470),(259,500),(250,520),(235,542),(220,558),(205,575),(190,597),(175,617),(160,634),(140,645),(120,654),(105,657),(92,653),(78,637),(68,615),(57,595),(44,575),(37,550),(36,530),(39,500),(44,470),(45,440),(42,415),(43,398),(38,388),(28,375),(18,358),(9,345),(7,335),(11,322),(7,312),(10,302),(16,295),(12,280),(14,270),(21,258),(25,253),(21,240),(24,232),(35,222),(42,217)],float)
K=4; a=cv2.imread(MOD)[...,:3]; g=cv2.resize(a,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC)
large=np.zeros(g.shape[:2],np.uint8); cv2.fillPoly(large,[np.int32(CONTOUR*K+K/2)],255)
noyau=lambda r:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1))
# intérieur : couleurs vives (peau, manche, coque), puis le trait sombre autour
h,s,v=cv2.split(cv2.cvtColor(g,cv2.COLOR_BGR2HSV)); vif=((v>150)&(s>40)).astype(np.uint8)*255
vif=cv2.bitwise_and(vif,cv2.erode(large,noyau(5))); n,l,st,_=cv2.connectedComponentsWithStats(vif); vif=np.isin(l,[i for i in range(1,n) if st[i,4]>1500]).astype(np.uint8)*255
plein=cv2.morphologyEx(vif,cv2.MORPH_CLOSE,noyau(9)); c,_=cv2.findContours(plein,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); plein[:]=0; cv2.drawContours(plein,c,-1,255,-1)
plein=cv2.bitwise_or(plein,cv2.erode(large,noyau(12)))
masque=cv2.bitwise_and(cv2.dilate(plein,noyau(10)),cv2.dilate(large,noyau(3)))
masque=(cv2.GaussianBlur(masque,(0,0),3.2)>127).astype(np.uint8)*255
# le trait : rien de clair venant du décor ne doit rester dedans
bord=(masque>0)&(plein==0); lum=cv2.cvtColor(g,cv2.COLOR_BGR2GRAY); sale=bord&(lum>75)&(edt(plein==0)>4)
i=edt(~(bord&~sale),return_distances=False,return_indices=True); g[sale]=g[i[0][sale],i[1][sale]]
i=edt(masque==0,return_distances=False,return_indices=True); g=g[i[0],i[1]]
alpha=cv2.GaussianBlur(masque,(0,0),1.6)
# main sans téléphone : la paume est peinte derrière les doigts, l'objet se place entre les deux
fond=np.array([(22,250),(40,232),(62,232),(86,243),(108,258),(126,272),(140,280),(146,268),(147,244),(156,239),(164,250),(163,270),(155,292),(150,318),(147,338),(134,356),(120,372),(60,372),(20,345),(12,300)],float)
PT=lambda p:[np.int32(np.array(p,float)*K+K/2)]
FRONT=[(-5,205),(48,214),(66,220),(75,227),(77,236),(71,244),(60,247),(47,246),(47,252),(62,253),(75,261),(91,273),(96,283),(90,291),(79,292),(62,285),(46,282),(46,285),(62,288),(80,299),(96,308),(101,316),(96,324),(85,325),(62,318),(46,314),(46,317),(62,319),(80,326),(89,333),(87,342),(75,346),(55,344),(42,343),(34,347),(20,356),(-5,356)]
TEL_Z=[(44,214),(50,180),(52,140),(70,128),(140,140),(156,160),(150,235),(146,246),(143,300),(139,344),(128,356),(118,361),(48,353),(40,344)]
z=np.zeros(g.shape[:2],np.uint8);cv2.fillPoly(z,PT(FRONT),255);z=cv2.bitwise_and(z,masque);tz=np.zeros_like(z);cv2.fillPoly(tz,PT(TEL_Z),255);tz=(tz>0)&(z==0)
pz=np.zeros_like(z);cv2.fillPoly(pz,PT(fond),255);pz=(cv2.GaussianBlur(pz,(0,0),8)>127)
g2,m2=g.copy(),masque.copy();yy=np.mgrid[0:g.shape[0],0:g.shape[1]][0]/K
ton=np.array([104,162,236])[None,None]*(1-.10*np.clip((yy[...,None]-250)/100,0,1));g2[tz&pz]=(np.broadcast_to(ton,g.shape)[tz&pz]);m2[tz&~pz]=0
cont,_=cv2.findContours(pz.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);tr=np.zeros_like(z);cv2.drawContours(tr,cont,-1,255,10);tr=(tr>0)&tz&(yy<285);g2[tr]=(20,50,110);m2[tr]=255
hs=cv2.cvtColor(g2,cv2.COLOR_BGR2HSV);vert=cv2.dilate(((hs[...,0]>21)&(hs[...,0]<75)&(hs[...,1]>60)&(yy<362)&(np.mgrid[0:g.shape[0],0:g.shape[1]][1]/K<112)).astype(np.uint8),noyau(3))>0
i=edt(vert,return_distances=False,return_indices=True);g2=np.where(vert[...,None],(g2[i[0],i[1]]*.85).astype(np.uint8),g2)
alpha2=cv2.GaussianBlur(m2,(0,0),1.6);alphaD=cv2.GaussianBlur(z,(0,0),1.6)
# mise en place : agrandissement de 1,4 pour le bras, épaule ajustée à la couture du dessin
sim=lambda p:(300+(p[0]-257)*1.4,918+(p[1]-490)*1.4)
paires=[(p,sim(p)) for p in[(10,140),(75,135),(150,150),(10,340),(75,300),(150,300),(138,350),(120,357),(150,230),(162,250),(100,250),(40,450),(120,440),(40,560),(110,655),(175,560),(200,580),(130,437),(257,490),(190,445)]]
paires+=[((223,391),(290,815)),((234,332),(297,735)),((247,306),(315,672)),((273,275),(352,615)),((273,245),(352,560)),((240,257),(306,583)),((198,280),(204,628)),((160,340),(152,725)),((156,372),(146,770)),((243,425),(303,850))]
src,dst=map(np.array,zip(*[(p,q) for p,q in paires])); f=RBFInterpolator(dst.astype(float),src.astype(float),kernel='thin_plate_spline',smoothing=0)
L,H=(X1-X0),(Y1-Y0); yy,xx=np.mgrid[0:H+1:10,0:L+1:10]; m=f(np.c_[xx.ravel()+X0,yy.ravel()+Y0]).reshape(*xx.shape,2)
ys,xs=np.mgrid[0:H*E,0:L*E].astype(np.float32); m=cv2.remap(m.astype(np.float32),xs/E/10,ys/E/10,cv2.INTER_LINEAR)*K+K/2
pl=lambda im,a,o:cv2.imwrite(o,np.dstack([cv2.remap(im,m[...,0],m[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE),cv2.remap(a,m[...,0],m[...,1],cv2.INTER_LINEAR,borderValue=0)]).astype(np.uint8))
pl(g,alpha,TEL);pl(g2,alpha2,PRISE);pl(g2,alphaD,DOIGTS)
