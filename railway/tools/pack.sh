#!/bin/sh
# tools/pack.sh RAW: raw meshes and pictures -> ../assets/railway/people
set -eu; cd "$(dirname "$0")/.."; O=../assets/railway/people; mkdir -p $O; node tools/pack.mjs "$1" $O | tail -1; python3 -I -c "
import sys,glob
from PIL import Image
for f in glob.glob(sys.argv[1]+'/*.png'): Image.open(f).save(sys.argv[2]+'/'+f.split('/')[-1][:-4]+'.webp',quality=82,exact=True)" "$1" $O
