#!/bin/bash

apt install python3-pip -y

git clone https://github.com/ultralytics/yolov5  # clone
cd yolov5
pip3 install -r requirements.txt

cd ..

pip3 install protobuf
pip3 install onnx
pip3 install onnxruntime-gpu
pip3 install flask
cp tools/yolov5_flask_server.py yolov5/yolov5_flask_server.py
