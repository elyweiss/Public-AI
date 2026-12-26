"""Deux vues de la tête neutre, pour y placer les repères du visage."""
import bpy,numpy as np,sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from corps import *
P=np.load('neutre.npz')['P'];bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
Fb=[f for f in F if max(f)<13380]
def ob(P,F,uv,im,n):
    me=bpy.data.meshes.new(n);me.from_pydata(P,[],F);me.polygons.foreach_set('use_smooth',[True]*len(F));u=me.uv_layers.new();u.data.foreach_set('uv',uv.ravel())
    m=bpy.data.materials.new(n);m.use_nodes=True;t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(im);p=m.node_tree.nodes['Principled BSDF'];m.node_tree.links.new(t.outputs[0],p.inputs[0]);p.inputs['Roughness'].default_value=.6;me.materials.append(m)
    o=bpy.data.objects.new(n,me);sc.collection.objects.link(o);return o
k=[i for i,f in enumerate(F) if max(f)<13380]
ob(P,[[v for v in F[i]] if len(set(F[i]))==4 else list(dict.fromkeys(F[i])) for i in k],UV[FU[k]].astype('f4'),A+'textures/skin_young_caucasian_male.jpg','corps')
m,a=lire(A+'proxies/eyes_high-poly.pack'); r=a['refs'].reshape(-1,3);PE=(P[r]*a['weights'].reshape(-1,3)[...,None]).sum(1); print('eyes',len(PE),a['offsets'].max(),PE.min(0),PE.max(0))
ob(PE,a['faceVerts'].reshape(-1,4).tolist(),a['uvs'].reshape(-1,2)[a['faceUVs'].reshape(-1,4)].astype('f4'),A+'textures/eyes_brown.png','yeux')
c=PE.mean(0)+np.array([0,0,-.03]); print('centre',c)
L=bpy.data.lights.new('s','AREA');L.energy=30;L.size=2;lo=bpy.data.objects.new('s',L);lo.location=c+np.array([-1,-2,1]);lo.rotation_euler=(Vector(c)-lo.location).to_track_quat('-Z','Y').to_euler();sc.collection.objects.link(lo)
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[1].default_value=.7
cd=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cd);sc.collection.objects.link(co);sc.camera=co;cd.lens=85;cd.sensor_width=36
sc.render.engine='CYCLES';sc.cycles.samples=16;sc.render.resolution_x=sc.render.resolution_y=768;sc.view_settings.view_transform='Standard'
bvh=BVHTree.FromPolygons([Vector(p) for p in P[:13380]],[list(dict.fromkeys(F[i])) for i in k]);R={}
import json
for n,y in (('n0',0),('n1',-45)):
    an=np.radians(y);d=np.array([np.sin(an),-np.cos(an),0])*1.0;co.location=c+d;co.rotation_euler=Vector(-d).to_track_quat('-Z','Y').to_euler();sc.render.filepath=f'{os.getcwd()}/{n}.png';bpy.ops.render.render(write_still=True)
    R[n]=[list(co.location),[list(x) for x in co.matrix_world.to_3x3()]]
json.dump(R,open('cams0.json','w'))
