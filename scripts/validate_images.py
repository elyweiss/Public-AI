import sys
import subprocess
from pathlib import Path

def main():
    out_dir = Path(sys.argv[1])
    ratio = sys.argv[2]
    images = sorted(p for p in out_dir.iterdir() if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"})
    if not images:
        print("ERR_NO_IMAGES")
        sys.exit(1)
    for img in images:
        res = subprocess.run(["identify", "-format", "%w %h", str(img)], capture_output=True, text=True)
        if res.returncode != 0:
            print(f"ERR_CORRUPT:{img.name}")
            sys.exit(1)
        w, h = map(int, res.stdout.strip().split())
        if ratio == "9:16" and h <= w:
            print(f"ERR_RATIO:{img.name}:{w}x{h}")
            sys.exit(1)
        if ratio == "16:9" and w <= h:
            print(f"ERR_RATIO:{img.name}:{w}x{h}")
            sys.exit(1)
        print(f"OK:{img.name}:{w}x{h}")

if __name__ == "__main__":
    main()
