from flask import Flask, jsonify
import psutil
import os
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# 指定要终止的两个 .py 文件路径
target_files = [
    os.path.abspath("basler_one.py"),
    os.path.abspath("basler_two.py"),
    os.path.abspath("basler_three.py")
]

def is_target_script(proc, targets):
    try:
        cmdline = proc.cmdline()
        for target in targets:
            if any(target in arg for arg in cmdline):
                return True
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        pass
    return False

def kill_target_scripts(targets):
    killed = []
    for proc in psutil.process_iter(['pid', 'name', 'cmdline']):
        if is_target_script(proc, targets):
            try:
                proc.terminate()
                killed.append({
                    "pid": proc.pid,
                    "cmd": " ".join(proc.cmdline())
                })
            except Exception as e:
                killed.append({
                    "pid": proc.pid,
                    "error": str(e)
                })
    return killed

@app.route('/kill', methods=['GET'])
def handle_kill():
    killed = kill_target_scripts(target_files)
    return jsonify({
        "status": "completed",
        "killed": killed
    })

if __name__ == "__main__":
    print("🧨 Killer 服务运行中：http://localhost:5011/kill")
    app.run(host='0.0.0.0', port=5011)