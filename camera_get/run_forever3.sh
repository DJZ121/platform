#!/bin/bash

while true
do
    echo "启动 basler_three.py ..."
    /mnt/datadisk/djz/python310/bin/python /mnt/datadisk/djz/Shinobi/camera_get/basler_three.py

    echo "basler_three.py 已退出，5 秒后重启..."
    sleep 5
done
