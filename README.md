# 中国高铁线路图

使用 Vite、原生 JavaScript ES Modules 和 SVG。构建产物为静态网站，可在支持静态文件的环境中托管。

## 本地开发

需要 Node.js 22.12 或更新版本。

```sh
npm ci
npm run dev
npm run build
npm run preview
```

`dev` 启动开发服务器，`build` 生成 `dist/`，`preview` 提供本地生产构建预览。请在 `index.html`、`src/`、`sources/` 和 `public/` 中编辑。已有 Sites 托管配置继续指向 `dist/`。

## 工程结构

| 路径 | 用途 |
| --- | --- |
| `index.html`、`src/styles/` | 页面结构、布局和主题 |
| `src/main.js`、`src/ui/` | 页面状态、线路和车次列表、详情及主题交互 |
| `src/map/` | 投影、SVG 绘制、缩放与拖拽 |
| `src/data/` | 基础线路、地理数据、官方补录、车站与时刻表快照，以及查询和轨迹解码 |
| `public/train-shapes/` | 车次轨迹分片，按需请求 |
| `sources/official.json` | 补录线路、资料出处和开通年份的编辑入口 |
| `scripts/` | 官方补录和连续轨迹生成工具 |

## 更新数据

修改 `sources/official.json` 后执行 `npm run data:official`，生成 `src/data/official.json`。脚本读取本地时刻表和轨迹分片，无需访问外部 API。常规构建直接使用已检入的快照。

运行 `node scripts/audit-alignments.cjs --details` 可检查全部线路坐标，并按最长示意区间查看缺少轨迹的线路。地图上的运营实线表示已匹配轨迹，点线表示站间示意，在建线路使用紫色虚线。

时刻表的每行依次记录车次、始发站、终到站、经停站、关联线路、来源、说明和轨迹 ID。地图按轨迹 ID 除以 128 向下取整选择分片。浏览器仅在需要补充经停表时请求 RailLog，保留快照日期和校验逻辑。

已有裁剪后的轨道数据可以用 `python scripts/connect_tracks.py INPUT.json src/data/connected.json` 重新生成连续路径。输入包含 `cities`、`routes`、`geometry`，需安装 NumPy 和 SciPy。数据出处和许可见网站的「数据说明」。
