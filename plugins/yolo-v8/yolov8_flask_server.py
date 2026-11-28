#!/usr/bin/env python3

import torch
import cv2
import easyocr
from ultralytics import YOLO
from ultralytics.utils.plotting import Annotator, colors
from flask import Flask, request, jsonify, render_template, send_file
import numpy as np
from io import BytesIO
import argparse
import logging
from werkzeug import serving

# ---------------- 初始化 EasyOCR ----------------
# 初始化 EasyOCR 阅读器，指定语言为英文，如果有 GPU 则使用 GPU 加速
print("Initializing EasyOCR...")
reader = easyocr.Reader(['en'], gpu=True)
print("EasyOCR initialized successfully.")

# ---------------- 初始化 Flask ----------------
app = Flask(__name__)

# ---------------- OCR函数：识别图像指定区域的文字 ----------------
def ocr_image(img, coordinates):
    # 取出坐标，并进行整数化处理
    x, y, w, h = int(coordinates[0]), int(coordinates[1]), int(coordinates[2]), int(coordinates[3])

    # 截取图像中对应区域
    img = img[y:h, x:w]

    # 灰度处理以便识别
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)

    # 使用 EasyOCR 进行文字识别
    result = reader.readtext(gray)
    largest_text = ""
    largest_area = 0
    ocr_confidence = 0.0

    for res in result:
        box = res[0]  # 文字框
        text = res[1]  # 文本内容
        confidence = res[2]  # 置信度

        # 计算该框的面积
        width = box[1][0] - box[0][0]
        height = box[2][1] - box[0][1]
        area = width * height

        # 选取面积最大的文字框作为结果
        if area > largest_area:
            largest_area = area
            largest_text = text
            ocr_confidence = confidence

    return largest_text, ocr_confidence


# ---------------- YOLO 检测器类 ----------------
class DetectionPredictor:

    # 图像预处理：缩放并转为 Tensor
    def preprocess(self, img, device):
        img_resized = cv2.resize(img, (640, 640))
        img_resized = torch.from_numpy(img_resized).to(device)
        img_resized = img_resized.half() if device == 'cuda' else img_resized.float()
        img_resized /= 255
        img_resized = img_resized.permute(2, 0, 1)  # [H,W,C] => [C,H,W]
        return img_resized

    # 后处理：还原坐标，提取置信度和类别信息
    def postprocess(self, preds, img, orig_img):
        boxes = preds[0].boxes
        if boxes is None or len(boxes) == 0:
            return []

        orig_h, orig_w = orig_img.shape[:2]
        model_h, model_w = img.shape[1:]
        processed_preds = []
        for box in boxes:
            xyxy = box.xyxy.cpu().numpy().flatten()
            xyxy[0] = xyxy[0] * (orig_w / model_w)
            xyxy[1] = xyxy[1] * (orig_h / model_h)
            xyxy[2] = xyxy[2] * (orig_w / model_w)
            xyxy[3] = xyxy[3] * (orig_h / model_h)

            conf = box.conf.item()
            cls = box.cls.item()

            processed_preds.append((xyxy, conf, cls))
        return processed_preds

    # 标注图像并构造 JSON 输出结果
    def annotate_and_return_json(self, preds, frame):
        detections = []

        for box in preds:
            xyxy = box[0]
            conf = box[1]
            cls = box[2]
            text_ocr, ocr_confidence = ocr_image(frame, xyxy)

            label = text_ocr if text_ocr else f'{int(cls)} {conf:.2f}'
            ocr_confidence = ocr_confidence if text_ocr else 0

            detections.append({
                'x': int(xyxy[0]),
                'y': int(xyxy[1]),
                'width': int(xyxy[2] - xyxy[0]),
                'height': int(xyxy[3] - xyxy[1]),
                'tag': label,
                'confidence': ocr_confidence
            })

        return detections

# 创建预测器实例
predictor = DetectionPredictor()

# ---------------- 图像上传接口 ----------------
@app.route('/upload', methods=['POST'])
def upload_image():
    if 'image' not in request.files:
        return jsonify({'error': 'No image uploaded'}), 400

    file = request.files['image']
    img = np.frombuffer(file.read(), np.uint8)
    img = cv2.imdecode(img, cv2.IMREAD_COLOR)

    img_tensor = predictor.preprocess(img, device)
    preds = model(img_tensor.unsqueeze(0))

    processed_preds = predictor.postprocess(preds, img_tensor, img)
    detections = predictor.annotate_and_return_json(processed_preds, img)

    return jsonify(detections)

# ---------------- 简单网页上传页面 ----------------
@app.route('/form')
def form():
    return '''
    <!doctype html>
    <title>Upload an Image</title>
    <h1>Upload new Image</h1>
    <form method=post enctype=multipart/form-data action="/upload">
      <input type=file name=image>
      <input type=submit value=Upload>
    </form>
    '''

# ---------------- 主程序入口 ----------------
if __name__ == '__main__':
    log = logging.getLogger('werkzeug')
    log.setLevel(logging.ERROR)
    ultralytics_logger = logging.getLogger('ultralytics')
    ultralytics_logger.setLevel(logging.ERROR)

    parser = argparse.ArgumentParser(description='YOLOv8 License Plate Detection Flask Server')
    parser.add_argument('--model', type=str, default='yolov8s.pt', help='Path to the YOLOv8 model file')
    parser.add_argument('--port', type=int, default=8090, help='Port for the Flask server to run on')
    args = parser.parse_args()

    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    print(f"Using device: {device}")

    print(f"Loading YOLOv8 model from {args.model}")
    model = YOLO(args.model)

    app.run(host='10.147.30.250', port=args.port)
