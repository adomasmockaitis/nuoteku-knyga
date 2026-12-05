"""Neues Foto einer Seite auf die bereits entzerrte alte Seite registrieren (SIFT + Homographie).
Alle Koordinaten der alten Seite bleiben gültig; Bereiche, die im alten Foto fehlten, kommen
aus dem neuen Foto. uv run --project tools/images python tools/images/register_photo.py <ref.png> <foto.jpg> <out.png> [out_h]"""
import sys
import cv2
import numpy as np

ref_p, photo_p, out_p = sys.argv[1:4]
ref = cv2.imread(ref_p); ph = cv2.imread(photo_p)
h, w = ref.shape[:2]
out_h = int(sys.argv[4]) if len(sys.argv) > 4 else h
sift = cv2.SIFT_create(8000)
g1 = cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(ph, cv2.COLOR_BGR2GRAY)
k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
m = cv2.BFMatcher().knnMatch(d2, d1, k=2)
good = [a for a, b in m if a.distance < 0.7 * b.distance]
src = np.float32([k2[a.queryIdx].pt for a in good]); dst = np.float32([k1[a.trainIdx].pt for a in good])
H, mask = cv2.findHomography(src, dst, cv2.RANSAC, 4.0)
inl = int(mask.sum())
out = cv2.warpPerspective(ph, H, (w, out_h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
cv2.imwrite(out_p, out)
# Restfehler der Inlier
pts = cv2.perspectiveTransform(src[mask.ravel() == 1].reshape(-1, 1, 2), H).reshape(-1, 2)
err = np.linalg.norm(pts - dst[mask.ravel() == 1], axis=1)
print(f"{out_p}: {len(good)} Treffer, {inl} Inlier, Fehler median {np.median(err):.1f}px p90 {np.percentile(err,90):.1f}px")
