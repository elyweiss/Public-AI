"""Corps 3D de l'avatar : maillage MakeHuman (CC0), vêtements, squelette et déformation."""
import gzip, json, struct
from pathlib import Path
import numpy as np


def lire_pack(chemin):
    b = gzip.decompress(Path(chemin).read_bytes())
    n = struct.unpack("<I", b[4:8])[0]
    entete = json.loads(b[8:8 + n])
    debut = (8 + n + 3) // 4 * 4
    types = {"Uint32Array": np.uint32, "Float32Array": np.float32, "Uint8Array": np.uint8, "Uint16Array": np.uint16, "Int32Array": np.int32, "Int16Array": np.int16, "Int8Array": np.int8}
    r = {a["name"]: np.frombuffer(b, types[a["type"]], a["length"], debut + a["offset"]) for a in entete["arrays"]}
    return entete["meta"], r


def lire_obj(chemin):
    v, vt, f, ft = [], [], [], []
    for l in open(chemin):
        p = l.split()
        if not p:
            continue
        if p[0] == "v":
            v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt":
            vt.append([float(x) for x in p[1:3]])
        elif p[0] == "f":
            q = [s.split("/") for s in p[1:]]
            f.append([int(s[0]) - 1 for s in q])
            ft.append([int(s[1]) - 1 for s in q])
    return np.array(v, np.float64), np.array(vt), f, ft


def rodrigues(r):
    r = np.asarray(r, float)
    a = np.linalg.norm(r, axis=-1, keepdims=True)
    k = r / np.maximum(a, 1e-9)
    K = np.zeros(r.shape[:-1] + (3, 3))
    K[..., 0, 1], K[..., 0, 2] = -k[..., 2], k[..., 1]
    K[..., 1, 0], K[..., 1, 2] = k[..., 2], -k[..., 0]
    K[..., 2, 0], K[..., 2, 1] = -k[..., 1], k[..., 0]
    s, c = np.sin(a)[..., None], np.cos(a)[..., None]
    return np.eye(3) + s * K + (1 - c) * (K @ K)


class Corps:
    def __init__(self, mpfb, morphes):
        mpfb = Path(mpfb)
        self.v, self.uv, f, ft = lire_obj(mpfb / "3dobjs/base.obj")
        self.f = [x for x in f if max(x) < 13380]
        self.ft = [y for x, y in zip(f, ft) if max(x) < 13380]
        for nom, poids in morphes.items():
            self.v += poids * self.cible(mpfb, nom)
        rig = json.load(open(mpfb / "rigs/standard/rig.default.json"))
        groupes = json.load(open(mpfb / "mesh_metadata/basemesh_vertex_groups.json"))
        def place(e):
            if e["strategy"] == "CUBE":
                a, b = groupes[e["cube_name"]][0]
                return self.v[a:b + 1].mean(0)
            if e["strategy"] == "VERTEX":
                return self.v[e["vertex_index"]]
            return self.v[e["vertex_indices"]].mean(0)
        ordre, reste = [], list(rig)
        while reste:
            for o in list(reste):
                if rig[o]["parent"] in ordre or not rig[o]["parent"]:
                    ordre.append(o); reste.remove(o)
        self.os = ordre
        self.i = {o: k for k, o in enumerate(ordre)}
        self.parent = [self.i[rig[o]["parent"]] if rig[o]["parent"] else -1 for o in ordre]
        self.tete = np.array([place(rig[o]["head"]) for o in ordre])
        self.bout = np.array([place(rig[o]["tail"]) for o in ordre])
        W = np.zeros((len(self.v), len(ordre)))
        for o, l in json.load(open(mpfb / "rigs/standard/weights.default.json"))["weights"].items():
            if o in self.i and l:
                l = np.array(l)
                W[l[:, 0].astype(int), self.i[o]] = l[:, 1]
        s = W.sum(1, keepdims=True)
        W[s[:, 0] == 0, self.i["root"]] = 1
        self.W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)

    def cible(self, mpfb, nom):
        d = np.zeros((19158, 3))
        for base in (Path(mpfb) / "targets" / f"{nom}.target.gz", Path(mpfb).parent / "faceunits01/targets/faceunits" / f"{nom}.target"):
            if base.exists():
                t = gzip.open(base, "rt") if base.suffix == ".gz" else open(base)
                for l in t:
                    p = l.split()
                    if len(p) == 4 and p[0][0] != "#":
                        d[int(p[0])] = [float(x) for x in p[1:]]
                return d
        raise FileNotFoundError(nom)

    def habit(self, pack):
        m, a = lire_pack(pack)
        n = m["vertexCount"]
        r, w = a["refs"].reshape(n, 3).astype(int), a["weights"].reshape(n, 3).astype(float)
        ech = np.array([abs(self.v[p, k] - self.v[q, k]) / d for k, (p, q, d) in enumerate(m["scale"])])
        v = (self.v[r] * w[..., None]).sum(1) + a["offsets"].reshape(n, 3) * ech
        W = (self.W[r] * w[..., None]).sum(1).clip(0)
        W /= W.sum(1, keepdims=True)
        f, ft, k = [], [], 0
        for t in a["faceSizes"].tolist():
            f.append(a["faceVerts"][k:k + t].astype(int).tolist()); ft.append(a["faceUVs"][k:k + t].astype(int).tolist()); k += t
        return dict(v=v, W=W, f=f, ft=ft, uv=a["uvs"].reshape(-1, 2), cache=set(a["deleteVerts"].tolist()))

    def transfos(self, rot, trans=(0, 0, 0)):
        """rot : {os: rotation 3x3 exprimée dans les axes du repos}, appliquée autour de la tête de l'os."""
        G = np.zeros((len(self.os), 4, 4))
        for k, o in enumerate(self.os):
            L = np.eye(4)
            R = rot.get(o)
            if R is not None:
                L[:3, :3] = R
                L[:3, 3] = self.tete[k] - R @ self.tete[k]
            G[k] = L if self.parent[k] < 0 else G[self.parent[k]] @ L
        G[:, :3, 3] += np.asarray(trans)
        return G

    @staticmethod
    def deformer(v, W, G):
        T = np.tensordot(W, G, (1, 0))
        return np.einsum("nij,nj->ni", T[:, :3, :3], v) + T[:, :3, 3]
