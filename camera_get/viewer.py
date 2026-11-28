from flask import Flask, send_from_directory, jsonify, render_template, request
from flask_cors import CORS
import os

# ✅ 只保留一次 Flask 初始化，确保模板路径正确
TEMPLATE_DIR = '/mnt/datadisk/djz/Shinobi/web/templates'
app = Flask(__name__, template_folder=TEMPLATE_DIR)
CORS(app)

PHOTO_ROOT = "/mnt/datadisk/djz/Shinobi/photos"

# 返回一级目录（监控器 ID）
@app.route('/list-monitors')
def list_monitors():
    monitors = [
        d for d in os.listdir(PHOTO_ROOT)
        if os.path.isdir(os.path.join(PHOTO_ROOT, d))
    ]
    return jsonify(monitors)

# 返回全部 session（子目录）列表
@app.route('/list-session/<monitor>')
def list_sessions(monitor):
    monitor_path = os.path.join(PHOTO_ROOT, monitor)
    sessions = [
        d for d in os.listdir(monitor_path)
        if os.path.isdir(os.path.join(monitor_path, d))
    ]
    return jsonify(sorted(sessions))

# 返回图片文件列表
@app.route('/list-images/<monitor>/<session>')
def list_images(monitor, session):
    folder = os.path.join(PHOTO_ROOT, monitor, session)
    if not os.path.exists(folder):
        return jsonify([])
    files = [f for f in os.listdir(folder) if f.lower().endswith(('.jpg', '.jpeg', '.png'))]
    return jsonify(sorted(files))

# 提供图片资源
@app.route('/images/<monitor>/<session>/<filename>')
def serve_image(monitor, session, filename):
    folder = os.path.join(PHOTO_ROOT, monitor, session)
    return send_from_directory(folder, filename)

# ✅ 新增接口：删除指定目录下所有图片
@app.route('/delete-images/<monitor>/<session>', methods=['DELETE'])
def delete_images(monitor, session):
    folder = os.path.join(PHOTO_ROOT, monitor, session)
    if not os.path.exists(folder):
        return jsonify({'success': False, 'error': '目录不存在'})

    try:
        deleted = 0
        for file in os.listdir(folder):
            if file.lower().endswith(('.jpg', '.jpeg', '.png')):
                os.remove(os.path.join(folder, file))
                deleted += 1
        return jsonify({'success': True, 'deleted': deleted})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

# ✅ 渲染 gallery.html 页面
@app.route('/gallery')
def gallery():
    return render_template('gallery.html')

# 新增接口
@app.route('/api/save-img-ports')
def api_save_img_ports():
    try:
        with open('/mnt/datadisk/djz/Shinobi/plugins/save_img_conf.json', 'r') as f:
            return jsonify(json.load(f))
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# 启动服务
if __name__ == '__main__':
    print("模板路径：", TEMPLATE_DIR)
    print("gallery.html 是否存在：", os.path.exists(os.path.join(TEMPLATE_DIR, 'gallery.html')))
    app.run(host='0.0.0.0', port=8066)
