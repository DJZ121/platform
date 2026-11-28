#!/bin/bash

while true
do
    echo "启动 basler_two.py ..."
    /mnt/datadisk/djz/python310/bin/python /mnt/datadisk/djz/Shinobi/camera_get/basler_two.py

    echo "basler_two.py 已退出，5 秒后重启..."
    sleep 5
done
