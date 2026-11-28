#!/bin/bash

# 后台运行两个脚本并各自重启
bash run_forever1.sh &
bash run_forever2.sh &
bash run_forever3.sh &
bash run_forever_stop.sh &
bash run_forever_viewer.sh &
bash run_forever_camget.sh &

# 等待子进程运行
wait

