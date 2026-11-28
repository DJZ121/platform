from flask import Flask, jsonify, request
import subprocess
import threading
import time
from pypylon import pylon
import os
from datetime import datetime
from flask_cors import CORS
import torch
import base64
import io
from PIL import Image

app = Flask(__name__)
CORS(app)
SAVE_DIR = "/mnt/datadisk/djz/result/log"  # 你要保存日志的文件夹
os.makedirs(SAVE_DIR, exist_ok=True)

def get_camera_ip(camera_name='camera1'):
    config_path = "/mnt/datadisk/djz/camera_img-vedio_get/camera_config.txt"
    if not os.path.exists(config_path):
        raise FileNotFoundError(f"配置文件未找到: {config_path}")

    with open(config_path, 'r') as f:
        for line in f:
            line = line.strip()
            if line.startswith(camera_name + "="):
                return line.split("=")[1].strip()
    raise ValueError(f"配置中未找到 {camera_name} 的 IP")

def get_fixed_camera():
    """连接配置文件中指定 IP 的 BaslerGigE 相机"""
    camera_ip = get_camera_ip('camera1')  # 只取 camera1 的 IP
    tl_factory = pylon.TlFactory.GetInstance()
    for dev_info in tl_factory.EnumerateDevices():
        if (dev_info.GetDeviceClass() == 'BaslerGigE' and
            dev_info.GetIpAddress() == camera_ip and
            dev_info.GetModelName() == 'acA1300-60gc'):
            print(f"连接到相机: {dev_info.GetModelName()} - {dev_info.GetIpAddress()}")
            return pylon.InstantCamera(tl_factory.CreateDevice(dev_info))
    raise EnvironmentError(f"指定相机（acA1300-60gc @ {camera_ip}）未找到。")

def generate_frames(camera):
    camera.Open()
    camera.StartGrabbing(pylon.GrabStrategy_LatestImageOnly)

    converter = pylon.ImageFormatConverter()
    converter.OutputPixelFormat = pylon.PixelType_BGR8packed
    converter.OutputBitAlignment = pylon.OutputBitAlignment_MsbAligned

    try:
        while camera.IsGrabbing():
            grab_result = camera.RetrieveResult(1000, pylon.TimeoutHandling_ThrowException)
            if grab_result.GrabSucceeded():
                image = converter.Convert(grab_result)
                frame = image.GetArray()
                yield frame
            grab_result.Release()
    finally:
        camera.StopGrabbing()
        camera.Close()

def start_rtsp_stream(camera, rtsp_url):
    frame_generator = generate_frames(camera)
    first_frame = next(frame_generator, None)
    if first_frame is None:
        print(f"无法捕获第一帧，终止推流：{rtsp_url}")
        return

    height, width = first_frame.shape[:2]
    print(f"开始推流 {width}x{height} 到 {rtsp_url}")

    ffmpeg_cmd = [
        'ffmpeg',
        '-y',
        '-f', 'rawvideo',
        '-pix_fmt', 'bgr24',
        '-s', f'{width}x{height}',
        '-r', '25',
        '-i', '-',
        '-vf', 'format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-tune', 'zerolatency',
        '-f', 'rtsp',
        rtsp_url
    ]

    process = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE)
    try:
        process.stdin.write(first_frame.tobytes())
        process.stdin.flush()
        for frame in frame_generator:
            process.stdin.write(frame.tobytes())
            process.stdin.flush()
    except BrokenPipeError:
        print("FFmpeg 推流已中断")
    finally:
        process.stdin.close()
        process.wait()

@app.route('/start_baslera_stream', methods=['POST'])
def start_basler_stream():
    try:
        camera = get_fixed_camera()
        rtsp_url = 'rtsp://localhost:8554/live'

        t = threading.Thread(target=start_rtsp_stream, args=(camera, rtsp_url), daemon=True)
        t.start()

        return jsonify({"status": "started", "rtsp": rtsp_url})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)})

@app.route("/save_log", methods=["POST"])
def save_log():
    log_text = request.form.get("log")
    if not log_text:
        return jsonify({"status": "error", "msg": "日志内容为空"}), 400

    now = datetime.now().strftime("%Y%m%d_%H%M%S")
    file_path = os.path.join(SAVE_DIR, f"log_{now}.txt")
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(log_text)

    return jsonify({"status": "ok", "path": file_path})

@app.route('/upload-screenshot', methods=['POST'])
def upload_screenshot():
    image = request.files.get('image')
    if not image:
        return jsonify({"status": "error", "message": "No image received"}), 400

    # 保存路径
    save_dir = '/mnt/datadisk/djz/result/image'
    os.makedirs(save_dir, exist_ok=True)

    # 保存文件
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_%f')
    save_path = os.path.join(save_dir, f'screenshot_{timestamp}.jpg')
    image.save(save_path)

    return jsonify({"status": "ok", "path": save_path})

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5005)
