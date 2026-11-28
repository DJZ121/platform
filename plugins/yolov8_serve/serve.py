from ultralytics import YOLO
from flask import Flask, request, jsonify
import numpy as np
import cv2
import os
import json
import threading

# ================== 路径配置 ==================
START_NODE_CONFIG = "/mnt/datadisk/djz/Shinobi/plugins/start_node_config.json"
WEIGHT_ROOT = "weight"   # weight/{plugin}/yolov8.pt

# ================== Flask ==================
app = Flask(__name__)

# ================== 全局模型缓存 ==================
MODELS = {}   # plugin_name -> YOLO model
LABELS = {}   # plugin_name -> [labels]
LOCK = threading.Lock()


# ================== 读取启用插件 ==================
def load_enabled_plugins():
    if not os.path.exists(START_NODE_CONFIG):
        print("❌ start_node_config.json not found")
        return []

    with open(START_NODE_CONFIG, "r", encoding="utf-8") as f:
        data = json.load(f)

    enabled = data.get("enabled", [])

    # ✅ 只保留 YOLOv8 插件（约定：名字里包含 YoloV8）
    v8_plugins = enabled   # 不过滤，全部允许
    # v8_plugins = [name for name in enabled if "YoloV8" in name or "yolov8" in name]

    print("✅ Enabled YOLOv8 plugins:", v8_plugins)
    return v8_plugins


# ================== 加载单个模型 ==================
def load_model(plugin_name):
    with LOCK:
        if plugin_name in MODELS:
            return

        model_path = os.path.join(WEIGHT_ROOT, plugin_name, "yolo.pt")
        label_path = os.path.join(WEIGHT_ROOT, plugin_name, "label.txt")

        if not os.path.exists(model_path):
            print(f"❌ Model not found: {model_path}")
            return

        print(f"🚀 Loading YOLOv8 model for [{plugin_name}]")
        MODELS[plugin_name] = YOLO(model_path)

        if os.path.exists(label_path):
            with open(label_path, "r", encoding="utf-8") as f:
                LABELS[plugin_name] = [line.strip() for line in f if line.strip()]
        else:
            LABELS[plugin_name] = []

        print(f"📄 Labels for [{plugin_name}]:", LABELS[plugin_name])


# ================== 初始化：预加载所有启用模型 ==================
ENABLED_V8_PLUGINS = load_enabled_plugins()
for name in ENABLED_V8_PLUGINS:
    load_model(name)


# ================== 推理接口 ==================
@app.route("/detect", methods=["POST"])
def detect():
    plugin_name = request.args.get("model")

    if not plugin_name:
        return jsonify({"error": "missing model parameter"}), 400

    if plugin_name not in ENABLED_V8_PLUGINS:
        return jsonify({"error": f"model [{plugin_name}] not enabled"}), 400

    if plugin_name not in MODELS:
        load_model(plugin_name)

    model = MODELS.get(plugin_name)
    labels = LABELS.get(plugin_name, [])

    if model is None:
        return jsonify({"error": f"model [{plugin_name}] not loaded"}), 500

    # ================== 读取图像 ==================
    data = np.frombuffer(request.data, np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)

    if img is None:
        return jsonify([])

    # ================== 推理 ==================
    results = model(img)[0]

    detections = []
    for box in results.boxes:
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        cls_id = int(box.cls[0])
        conf = float(box.conf[0])

        if 0 <= cls_id < len(labels):
            tag = labels[cls_id]
        else:
            tag = f"class_{cls_id}"

        detections.append({
            "x": x1,
            "y": y1,
            "width": x2 - x1,
            "height": y2 - y1,
            "confidence": conf,
            "tag": tag
        })

    return jsonify(detections)


# ================== 启动 ==================
if __name__ == "__main__":
    print("🔥 YOLOv8 multi-model serve started")
    app.run(host="0.0.0.0", port=9001)
