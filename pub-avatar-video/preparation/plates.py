"""Décors sans la personne (LaMa). f/ : images extraites de la vidéo ; sam/ : modèles enc.onnx, dec.onnx, lama.pt ; pl/ : résultat."""
from seg import *
import torch
torch.set_num_threads(4);L=torch.jit.load('sam/lama.pt',map_location='cpu').eval()
def lama(im,m):
    h,w=im.shape[:2];H,W_=(h+7)//8*8,(w+7)//8*8
    a=cv2.copyMakeBorder(im,0,H-h,0,W_-w,cv2.BORDER_REFLECT)[...,::-1].copy();b=cv2.copyMakeBorder(m.astype('uint8'),0,H-h,0,W_-w,cv2.BORDER_REFLECT)
    with torch.no_grad(): o=L(torch.from_numpy(a).permute(2,0,1)[None].float()/255,torch.from_numpy(b)[None,None].float())[0].permute(1,2,0).numpy()
    return (o[:h,:w,::-1]*255).clip(0,255).astype('uint8').copy()
def poly(*P,s=(606,1078)):
    z=np.zeros(s,'uint8')
    for p in P: cv2.fillPoly(z,[np.array(p,'int32')],1)
    return z>0
R=lambda x0,y0,x1,y1:[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
def dil(m,k): return cv2.dilate(m.astype('uint8'),np.ones((k,k)))>0
F=lambda n:cv2.imread(f'f/{n}.png')
if __name__=='__main__':
    J={}
    # pose de l'aimant : femme, sacoche, légende
    J['snap']=(F('snap'),poly([(383,190),(388,120),(405,60),(460,35),(530,60),(600,130),(640,240),(640,400),(620,606),(395,606),(392,480)],[(560,300),(800,200),(840,0),(1078,0),(1078,606),(660,606),(700,430),(600,430)],R(40,455,480,560)))
    J['press']=(F('press'),poly([(430,120),(470,95),(560,100),(600,190),(640,262),(740,262),(850,225),(860,320),(640,350),(650,470),(860,606),(425,606),(435,470),(410,360),(330,372),(330,265),(420,235)]))
    J['call']=(F('call'),poly([(600,110),(700,100),(800,130),(830,220),(830,300),(870,440),(840,606),(560,606),(530,430),(540,320),(600,260),(585,180)]))
    J['det']=(F('det'),poly([(480,0),(960,0),(990,260),(960,420),(900,470),(760,470),(740,575),(480,570),(300,540),(265,480),(262,190),(340,165),(480,170)],R(20,40,475,115)))
    J['carry']=(F('carry'),poly([(330,0),(760,0),(765,440),(740,580),(700,606),(330,606),(300,300),(290,120)]))
    r=[]
    for n,(im,m) in J.items():
        o=lama(im,m);cv2.imwrite(f'pl/{n}.png',o);z=im.copy();z[m]=(z[m]*.5+[128,0,128]).astype('uint8');r.append(np.hstack([z,o]))
    cv2.imwrite('pl.jpg',cv2.resize(np.vstack(r),None,fx=.75,fy=.75,interpolation=3))
