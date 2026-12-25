"""Extrait de la vraie vidéo les images dont chaque plan a besoin, 30 par seconde, recadrées.
usage : python images.py <dossier privé video/> <sortie>
extraits.json donne, pour chaque extrait : début et fin en secondes, cadre [x, y, largeur, hauteur] dans la vidéo source."""
import json,os,subprocess,sys
src,out=sys.argv[1:3]; nb={}
for nom,e in json.load(open(src+'/extraits.json',encoding='utf-8')).items():
    d=f'{out}/{nom}'; os.makedirs(d,exist_ok=True); x,y,w,h=e['cadre']; L=1080; H=round(L*h/w)
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(e['debut']),'-t',str(round(e['fin']-e['debut'],3)),'-i',src+'/source.mp4','-an',
        '-vf',f'crop={w}:{h}:{x}:{y},fps=30,scale={L}:{H}:flags=lanczos','-q:v','2',f'{d}/%03d.jpg'],check=True)
    nb[nom]=len(os.listdir(d))
json.dump(nb,open(out+'/nombre.json','w')); print(len(nb),'extraits,',sum(nb.values()),'images')
