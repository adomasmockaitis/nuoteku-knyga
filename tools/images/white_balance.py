"""Weißabgleich für ein Seitenfoto mit Farbstich (z. B. gelbes Kunstlicht).

Das hellste Papierweiß (oberste 3 % Helligkeit) wird auf neutrales Weiß gezogen,
danach wird die Sättigung leicht angehoben. Überschreibt die Datei (vorher sichern).

uv run --with opencv-python-headless --with numpy python tools/images/white_balance.py <bild> [--target 238] [--sat 1.15]
"""
import argparse

import cv2
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("image")
ap.add_argument("--target", type=float, default=238)
ap.add_argument("--sat", type=float, default=1.15)
a = ap.parse_args()

im = cv2.imread(a.image).astype(np.float32)
v = im.max(axis=2)
white = im[v > np.percentile(v, 97)].mean(axis=0)
gain = a.target / white
out = np.clip(im * gain, 0, 255).astype(np.uint8)
hsv = cv2.cvtColor(out, cv2.COLOR_BGR2HSV).astype(np.float32)
hsv[..., 1] = np.clip(hsv[..., 1] * a.sat, 0, 255)
out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
cv2.imwrite(a.image, out)
print("Weiß vorher (BGR):", white.round(), "Faktoren:", gain.round(3))
