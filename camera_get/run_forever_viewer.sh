#!/bin/bash

while true
do
    echo "启动 viewer.py ..."
    /mnt/datadisk/djz/python310/bin/python /mnt/datadisk/djz/Shinobi/camera_get/viewer.py

    echo "viewer.py 已退出，5 秒后重启..."
    sleep 5
done
