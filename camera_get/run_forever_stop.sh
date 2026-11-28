#!/bin/bash

while true
do
    echo "启动 stop.py ..."
    /mnt/datadisk/djz/python310/bin/python /mnt/datadisk/djz/Shinobi/camera_get/stop.py

    echo "stop.py 已退出，5 秒后重启..."
    sleep 5
done
