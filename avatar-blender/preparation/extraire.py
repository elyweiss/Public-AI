"""Extrait des captures de mouvement CMU (http://mocap.cs.cmu.edu) au format lu par scripts/mouvement.py.

    python extraire.py cmu.h5 humanoid_CMU_V2020.xml dossier nom=clip[:debut:fin] ...

cmu.h5 : https://storage.googleapis.com/dm_control/cmu_2020_dfe3e9e0.h5 ; le .xml est dans le paquet dm_control.
"""
import sys, os
import xml.etree.ElementTree as ET
import h5py
import numpy as np

FPS = 30


def quat_mat(q):
    q = np.asarray(q, float)
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    w, x, y, z = np.moveaxis(q, -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
                     2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
                     2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1).reshape(q.shape[:-1] + (3, 3))


def squelette(xml):
    noms, R0, P0 = [], [], []

    def lire(e, R, p):
        for b in e.findall('body'):
            pos = np.array([float(v) for v in b.get('pos', '0 0 0').split()])
            q = [float(v) for v in b.get('quat', '1 0 0 0').split()]
            r, o = (np.eye(3), np.zeros(3)) if R is None else (R @ quat_mat(q), p + R @ pos)
            noms.append(b.get('name')); R0.append(r); P0.append(o)
            lire(b, r, o)
    lire(ET.parse(xml).getroot().find('worldbody'), None, None)
    return noms, np.array(R0), np.array(P0)


def verifier(noms, P, Q, R0, P0):
    """Les rotations lues doivent bien pointer chaque os vers le suivant."""
    M = quat_mat(Q)
    for a, b in (('lfemur', 'ltibia'), ('rtibia', 'rfoot'), ('lhumerus', 'lradius'), ('rradius', 'rwrist'), ('upperback', 'thorax'), ('lclavicle', 'lhumerus')):
        i, j = noms.index(a), noms.index(b)
        u = M[:, i] @ (R0[i].T @ (P0[j] - P0[i])); v = P[:, j] - P[:, i]
        c = np.sum(u * v, 1) / np.linalg.norm(u, axis=1) / np.linalg.norm(v, axis=1)
        assert c.min() > 0.99, (a, b, c.min())


def main():
    h5, xml, dossier, *clips = sys.argv[1:]
    noms, R0, P0 = squelette(xml)
    os.makedirs(dossier, exist_ok=True)
    with h5py.File(h5) as f:
        for c in clips:
            nom, ref = c.split('=')
            ref, *b = ref.split(':')
            g = f['CMU_' + ref]
            w, dt = g['walkers/walker_0'], float(g.attrs['dt'])
            P = w['body_positions'][:].T.reshape(-1, len(noms), 3)
            Q = w['body_quaternions'][:].T.reshape(-1, len(noms), 4)
            # le fichier commence à lhipjoint (sans root) et ajoute un point au bout de la tête
            ordre = [0] + [i - 1 for i in range(1, 17)] + list(range(17, len(noms)))
            P, Q = P[:, ordre], Q[:, ordre]
            verifier(noms, P, Q, R0, P0)
            for i in range(1, len(Q)):  # signe continu
                s = np.sum(Q[i] * Q[i - 1], -1, keepdims=True) < 0
                Q[i] = np.where(s, -Q[i], Q[i])
            t0, t1 = (float(b[0]), float(b[1])) if b else (0, (len(P) - 1) * dt)
            t = np.arange(t0, min(t1, (len(P) - 1) * dt), 1 / FPS) / dt
            i = np.minimum(t.astype(int), len(P) - 2); k = (t - i)[:, None, None]
            P, Q = P[i] * (1 - k) + P[i + 1] * k, Q[i] * (1 - k) + Q[i + 1] * k
            Q /= np.linalg.norm(Q, axis=-1, keepdims=True)
            np.savez_compressed(os.path.join(dossier, nom + '.npz'), pos=P.astype('f4'), quat=Q.astype('f4'), noms=np.array(noms), R0=R0.astype('f4'), P0=P0.astype('f4'), source='CMU ' + ref)
            print(nom, ref, f'{len(P) / FPS:.1f} s')


main()
