#!/bin/bash
sed -i 's/\r$//' ./tools/downloadYolo.sh
sh ./tools/downloadYolo.sh
sed -i 's/\r$//' ./tools/downloadWeights.sh
sh ./tools/downloadWeights.sh
