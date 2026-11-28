#!/bin/bash

while true
do
    echo "启动 basler_one.py ..."
    /mnt/datadisk/djz/python310/bin/python /mnt/datadisk/djz/Shinobi/camera_get/basler_one.py

    echo "basler_one.py 已退出，5 秒后重启..."
    sleep 5
done
