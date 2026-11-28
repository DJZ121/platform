from flask import Flask, jsonify, request
import pymysql
import json
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# 导入 Basler 相机库
try:
    from pypylon import pylon
    PYLON_AVAILABLE = True
except ImportError:
    PYLON_AVAILABLE = False
    print("⚠️ pypylon 库未安装，相机搜索功能将不可用")

class ShinobiMonitorQuery:
    def __init__(self):
        self.db_config = {
            'host': '127.0.0.1',
            'user': 'majesticflame',
            'password': 'djz123456',
            'database': 'ccio',
            'port': 3306,
            'charset': 'utf8mb4'
        }

    def get_all_monitors_with_plugins(self):
        try:
            conn = pymysql.connect(**self.db_config)
            cursor = conn.cursor()

            cursor.execute("SELECT ke, mid, name, details FROM Monitors")
            results = cursor.fetchall()
            monitors = []

            for ke, mid, name, details_json in results:
                try:
                    details = json.loads(details_json)
                except:
                    details = {}

                plugin_info = self._analyze_plugin_usage(details)

                monitors.append({
                    'group_key': ke,
                    'monitor_id': mid,
                    'name': name,
                    'plugin': plugin_info['name']
                })

            return monitors

        except Exception as e:
            print(f"查询所有相机错误: {e}")
            return []

        finally:
            if 'conn' in locals():
                conn.close()

    def _analyze_plugin_usage(self, details):
        # 这里用你之前的分析逻辑，简化演示
        if details.get('detector') != '1':
            return {'name': 'No detector enabled'}
        if details.get('detector_use_detect_object') == '1':
            detectors_selected = details.get('detectors_selected')
            if detectors_selected:
                if isinstance(detectors_selected, list) and len(detectors_selected) > 0:
                    return {'name': detectors_selected[0]}
                elif isinstance(detectors_selected, str):
                    try:
                        selected_list = json.loads(detectors_selected)
                        if isinstance(selected_list, list) and len(selected_list) > 0:
                            return {'name': selected_list[0]}
                    except:
                        pass
            return {'name': 'YoloV5'}
        return {'name': 'Unknown'}

query = ShinobiMonitorQuery()

@app.route('/api/get-monitors')
def api_get_monitors():
    monitors = query.get_all_monitors_with_plugins()
    return jsonify(monitors)

@app.route('/api/save-image', methods=['POST'])
def api_save_image():
    data = request.json
    monitor_id = data.get('monitor_id')
    plugin = data.get('plugin')
    if not monitor_id or not plugin:
        return jsonify({'error': '参数错误'}), 400

    # 这里是调用你插件的保存接口或逻辑，比如通过进程消息、webhook、命令行等
    # 这里只打印示范
    print(f"触发保存 - 相机ID: {monitor_id}, 插件: {plugin}")

    # TODO: 实现插件保存触发逻辑，比如调用对应插件接口或发送命令

    return jsonify({'status': 'success'})

# 新增接口：读取每个插件目录下的 conf.json 并提取 httpPort
@app.route('/api/get-plugin-ports')
def get_plugin_ports():
    plugin_ports = {}
    try:
        for plugin_name in os.listdir(PLUGIN_BASE_DIR):
            plugin_path = os.path.join(PLUGIN_BASE_DIR, plugin_name)
            conf_path = os.path.join(plugin_path, 'conf.json')

            if not os.path.isdir(plugin_path) or not os.path.isfile(conf_path):
                continue

            try:
                with open(conf_path, 'r', encoding='utf-8') as f:
                    conf = json.load(f)
                    http_port = conf.get('httpPort')
                    if http_port:
                        plugin_ports[plugin_name] = http_port
            except Exception as e:
                print(f"读取插件 {plugin_name} 的 conf.json 失败: {e}")
                continue

        return jsonify(plugin_ports)

    except Exception as e:
        print(f"读取插件端口失败: {e}")
        return jsonify({'error': '读取失败'}), 500


# 新增接口：搜索所有可用的 Basler GigE 相机
@app.route('/api/search-cameras')
def api_search_cameras():
    """
    搜索并返回所有可用的 Basler GigE 相机信息
    """
    if not PYLON_AVAILABLE:
        return jsonify({
            'status': 'error',
            'message': 'pypylon 库未安装，无法搜索相机'
        }), 500

    try:
        tl_factory = pylon.TlFactory.GetInstance()
        devices = tl_factory.EnumerateDevices()
        
        # 过滤 Basler GigE 相机
        basler_devices = [dev_info for dev_info in devices if dev_info.GetDeviceClass() == 'BaslerGigE']
        
        if not basler_devices:
            return jsonify({
                'status': 'success',
                'cameras': [],
                'message': '未找到 Basler GigE 相机'
            }), 200
        
        # 提取相机信息
        cameras = []
        for dev_info in basler_devices:
            camera_info = {
                'model_name': dev_info.GetModelName(),
                'ip_address': dev_info.GetIpAddress(),
                'serial_number': dev_info.GetSerialNumber(),
                'device_class': dev_info.GetDeviceClass()
            }
            cameras.append(camera_info)
        
        return jsonify({
            'status': 'success',
            'cameras': cameras,
            'count': len(cameras)
        }), 200
        
    except Exception as e:
        print(f"相机搜索错误: {str(e)}")
        return jsonify({
            'status': 'error',
            'message': f'搜索相机时出错：{str(e)}'
        }), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)
