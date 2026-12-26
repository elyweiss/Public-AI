"""Pose un vêtement MakeHuman sur le corps."""
import numpy as np
from corps import *
def prox(f,P):
    m,a=lire(A+f) ; r=a['refs'].reshape(-1,3)
    s=[abs(P[i][k]-P[j][k])/d*1 for (i,j,d),k in zip(m['scale'],(0,2,1))]  # x, y(haut), z(prof) en m
    o=a['offsets'].reshape(-1,3); O=np.c_[o[:,0]*s[0],-o[:,2]*s[2],o[:,1]*s[1]]
    fv=a['faceVerts'].reshape(-1,4); return (P[r]*a['weights'].reshape(-1,3)[...,None]).sum(1)+O,[list(dict.fromkeys(f)) for f in fv.tolist()],a['uvs'].reshape(-1,2),a['faceUVs'].reshape(-1,4),m,a
