import pymysql
import json
from typing import Optional, Dict, Any


class ShinobiMonitorQuery:
    def __init__(self):
        # 使用您conf.json中的数据库配置
        self.db_config = {
            'host': '127.0.0.1',
            'user': 'majesticflame',
            'password': 'djz123456',  # 空密码
            'database': 'ccio',
            'port': 3306,
            'charset': 'utf8mb4'
        }

    def get_all_monitors(self):
        """获取所有相机信息"""
        try:
            conn = pymysql.connect(**self.db_config)
            cursor = conn.cursor()

            cursor.execute("SELECT ke, mid, name FROM Monitors")
            results = cursor.fetchall()

            if results:
                print("数据库中的所有相机:")
                for ke, mid, name in results:
                    print(f"  组密钥: {ke}, 相机ID: {mid}, 名称: {name}")
            else:
                print("数据库中没有找到任何相机")

            return results

        except Exception as e:
            print(f"查询所有相机错误: {e}")
            return None
        finally:
            if 'conn' in locals():
                conn.close()

    def get_monitor_by_database(self, monitor_id: str) -> Optional[Dict[str, Any]]:
        """通过PyMySQL查询相机信息"""
        try:
            conn = pymysql.connect(**self.db_config)
            cursor = conn.cursor()

            cursor.execute(
                "SELECT ke, mid, name, details FROM Monitors WHERE mid=%s",
                (monitor_id,)
            )

            result = cursor.fetchone()
            if result:
                ke, mid, name, details_json = result

                try:
                    details = json.loads(details_json)
                except json.JSONDecodeError:
                    details = {}

                plugin_info = self._analyze_plugin_usage(details)

                return {
                    'group_key': ke,
                    'monitor_id': mid,
                    'name': name,
                    'plugin': plugin_info,
                    'details': details
                }

            return None

        except Exception as e:
            print(f"数据库查询错误: {e}")
            return None
        finally:
            if 'conn' in locals():
                conn.close()

    def _analyze_plugin_usage(self, details: Dict[str, Any]) -> Dict[str, Any]:
        """精确分析相机配置中使用的具体插件"""
        if details.get('detector') != '1':
            return {'type': 'none', 'name': 'No detector enabled'}

            # 检查是否使用内置PamDiff检测器
        if details.get('detector_pam') == '1':
            return {'type': 'built-in', 'name': 'PamDiff'}

            # 检查外部插件
        if details.get('detector_use_detect_object') == '1':
            # 首先检查 detectors_selected 字段 - 这是关键字段！
            detectors_selected = details.get('detectors_selected')
            if detectors_selected:
                if isinstance(detectors_selected, list) and len(detectors_selected) > 0:
                    # 返回第一个选择的检测器
                    return {'type': 'ai_detection', 'name': detectors_selected[0]}
                elif isinstance(detectors_selected, str):
                    # 如果是字符串，尝试解析为JSON
                    try:
                        selected_list = json.loads(detectors_selected)
                        if isinstance(selected_list, list) and len(selected_list) > 0:
                            return {'type': 'ai_detection', 'name': selected_list[0]}
                    except:
                        pass

                        # 如果没有找到 detectors_selected，检查级联配置
            cascades = details.get('detector_cascades', '{}')
            try:
                cascade_config = json.loads(cascades) if cascades else {}
                if cascade_config and len(cascade_config) > 0:
                    return {'type': 'opencv', 'name': 'OpenCV'}
            except:
                pass

                # 检查是否有自定义检测配置
            custom_detect = details.get('cust_detect', '')
            if 'ysj_plane' in custom_detect.lower():
                return {'type': 'yolo', 'name': 'ysj_plane_yolov5'}
            elif 'lq_car' in custom_detect.lower():
                return {'type': 'yolo', 'name': 'lq_car_yolov5'}
            elif 'yolov8' in custom_detect.lower():
                return {'type': 'yolo', 'name': 'YoloV8'}
            elif 'tensorflow' in custom_detect.lower():
                return {'type': 'tensorflow', 'name': 'Tensorflow'}

                # 默认返回通用YoloV5
            return {'type': 'yolo', 'name': 'YoloV5'}

        if details.get('detector_lisence_plate') == '1':
            return {'type': 'openalpr', 'name': 'OpenALPR'}

        return {'type': 'unknown', 'name': 'Unknown detector plugin'}

    def get_selected_detector_plugin(self, monitor_id: str) -> str:
        """获取指定相机选择的检测器插件名称"""
        monitor_info = self.get_monitor_by_database(monitor_id)

        if not monitor_info:
            return "Monitor not found"

        return monitor_info['plugin']['name']


def main():
    query = ShinobiMonitorQuery()

    # 查询所有相机
    print("=== 查询所有相机 ===")
    all_monitors = query.get_all_monitors()

    if all_monitors:
        print("\n=== 查询具体相机插件信息 ===")
        for ke, mid, name in all_monitors:
            plugin_name = query.get_selected_detector_plugin(mid)
            print(f"相机名称: {name}")
            print(f"相机ID: {mid}")
            print(f"使用的插件: {plugin_name}")
            print("-" * 40)


if __name__ == "__main__":
    main()
