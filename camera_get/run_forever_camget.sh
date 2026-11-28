#!/bin/bash

while true
do
    echo "启动 get_camera.py ..."
    /mnt/datadisk/djz/python310/bin/python /mnt/datadisk/djz/Shinobi/camera_get/get_camera.py

    echo "get_camera.py 已退出，5 秒后重启..."
    sleep 5
done
