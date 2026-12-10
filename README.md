# 中国高铁线路图

使用 Vite、原生 JavaScript ES Modules 和 SVG。构建产物为静态网站，可在支持静态文件的环境中托管。

## 线路信息

当前数据收录 **255 条运营线路及动车径路、33 条在建线路、5 条规划线路**。地图按线路或分段记录开通年份、车站、时速和依据。运营线路使用公开资料支持的运营时速。在建和规划线路使用设计时速或规划速度目标。

| 类别 | 线路示例 | 区段或时速 |
| --- | --- | --- |
| 运营 | 哈伊高铁 | 哈尔滨至伊春西，最高运营时速 250 km/h |
| 运营 | 怀兴城际廊兴段 | 廊坊北至大兴机场，最高运营时速 200 km/h |
| 运营 | 巢马高铁 | 巢湖东至马鞍山东，设计时速 350 km/h，运营时速待核实 |
| 在建 | 京滨城际南段 | 北辰至滨海西，设计时速 250 km/h |
| 规划 | 成都外环铁路 | 地图收录四个规划区段，整体预可研速度目标 200–250 km/h |
| 规划 | 甬台温高铁新建客专 | 宁波西至温州东，规划设计时速 350 km/h |

<details>
<summary>查看完整线路数据及收录口径</summary>

- 运营线路收录在[基础线路表](src/data/rail.json)、[补充路网](src/data/network.json)及[运营补录与证据](sources/official.json)。连续轨迹见[基础路网轨迹](src/data/connected.json)和[补录线路快照](src/data/official.json)。
- 在建及规划线路分别见[在建项目](src/data/construction.json)和[规划项目](src/data/planning.json)。项目记录含资料日期、线路状态、走向点和适用的设计时速。
- 运营线路的实线表示已匹配的轨迹，点线表示站间示意。在建用长虚线，规划用点划线。设计时速区间按上限配色，缺少时速的线路以灰色显示。
- 开通年份对应当时办理客运的图示区段，分段记录的工程可分别查看开通年份和出处。

</details>

## 引用资料

线路与项目来源保存在相应数据记录中，地图详情可查看对应的公开资料和交叉引用。

<details>
<summary>展开主要线路、轨迹与时刻表来源</summary>

| 用途 | 资料 |
| --- | --- |
| 客运开通和线路核对 | [国家铁路局](https://www.nra.gov.cn/)、[中国国家铁路集团](https://www.china-railway.com.cn/)、[巢马高铁开通及站点](http://ex.chinadaily.com.cn/exchange/partners/82/rss/channel/cn/columns/j3u3t6/stories/WS6b096e63e4b0e14252fce09f.html)、[怀兴城际廊兴段开通](http://www.china-railway.com.cn/xwzx/zhxw/202412/t20241230_140166.html) |
| 建设和规划 | [京滨城际南段和津潍高铁](https://www.tjftz.gov.cn/contents/6520/357667.html)、[成渝地区双城经济圈多层次轨道交通规划](https://www.ndrc.gov.cn/xxgk/zcfb/tz/202112/P020211222663409586824.pdf)、[成都外环铁路速度目标](http://sc.people.com.cn/n2/2020/0728/c379471-34187172.html)、[甬台温高铁公开方案](https://www.hzzx.gov.cn/cshz/content/2025-09/19/content_9086295.htm) |
| 轨道几何与底图 | [OpenStreetMap 贡献者（ODbL 1.0）](https://www.openstreetmap.org/copyright)、[基础轨道 GeoJSON 快照](https://github.com/linroger/china-hsr-simulation/blob/755d233b797d08090617bfae38a0ee8f0940c211/public/hsr-rails.geojson)、[Natural Earth](https://www.naturalearthdata.com/) |
| 客运时刻、站点与车次轨迹 | [中国铁路 GTFS 快照（CC BY 4.0）](https://github.com/wensimehrp/chinese-railway-gtfs/releases/tag/gtfs-20261124-112841)、[RailLog 时刻表接口](https://raillog.top/api-docs/timetable.html) |
| 历史路网和开通年份交叉核对 | [中国交通网络历史数据（Ma 与 Tang）](https://github.com/malin84/transportation_networks_of_china)、[中国高铁线路列表](https://zh.wikipedia.org/zh-cn/中华人民共和国高铁线路列表) |

运行 `node scripts/audit-regional-sources.cjs` 可按资料发布方列出 34 个省级行政区已引用的省级及地方政务资料。

</details>

## 本地开发

需要 Node.js 22.12 或更新版本。

```sh
npm ci
npm run dev
npm run build
npm run preview
npm run format:check
```

`dev` 启动开发服务器，`build` 生成 `dist/`，`preview` 提供本地生产构建预览。请在 `index.html`、`src/`、`sources/` 和 `public/` 中编辑。使用 `npm run format` 通过 Oxc 的 Oxfmt 格式化 HTML、CSS 和 JavaScript。

## GitHub Pages

在仓库的 **Settings → Pages** 中将 **Source** 设为 **GitHub Actions**。推送到 `main` 后，工作流会安装锁定的依赖，检查格式和轨迹数据，并构建、发布 `dist/`。也可从 **Actions → Deploy to GitHub Pages** 手动运行。部署结果页会显示站点地址。

[查看发布工作流](.github/workflows/deploy-pages.yml)

## 工程结构

| 路径 | 用途 |
| --- | --- |
| `index.html`、`src/styles/` | 页面结构、布局和主题 |
| `src/main.js`、`src/ui/` | 页面状态、线路和车次列表、详情及主题交互 |
| `src/map/` | 投影、SVG 绘制、缩放与拖拽 |
| `src/data/` | 基础线路、地理数据、官方补录、车站与时刻表快照，以及查询和轨迹解码 |
| `public/train-shapes/` | 车次轨迹分片，按需请求 |
| `sources/official.json` | 补录线路、资料出处和开通年份的编辑入口 |
| `scripts/` | 线路补录、轨迹审计和 GeoJSON 导出 |

## 更新数据

修改 `sources/official.json` 后执行 `npm run data:official`，生成 `src/data/official.json`。脚本读取本地时刻表和轨迹分片，无需访问外部 API。常规构建直接使用已检入的快照。

运行 `node scripts/audit-alignments.cjs` 校验所有线路的站点顺序、轨迹起讫、项目数据和车次轨迹分片。加上 `--details` 可查看最长示意缺口、相距超过 1 公里的同名锚点和项目接轨缺口。统计中的已匹配区间允许最多 750 米的示意接线，地图仍将这些接线绘制为点线。运营实线表示已匹配轨迹，细圆点表示运营线路缺少轨迹。长虚线表示在建，点划线表示规划。项目按设计时速共用时速配色，设计时速区间按上限着色，缺少设计时速时用灰色。项目详情说明轨迹与站点位置的数据精度。

补录项目时核对国务院国资委、省级政府及其发改委、交通运输厅、国资委和生态环境厅的公开资料。用开工、试运行和正式开通公告分别确认项目阶段，以批复和环评材料核对路线与站点。按已核实的区段记录资料日期和链接，其他可交叉核对的政府资料可列入 `supportingSources`。


时刻表的每行依次记录车次、始发站、终到站、经停站、关联线路、来源、说明和轨迹 ID。地图按轨迹 ID 除以 128 向下取整选择分片。浏览器仅在需要补充经停表时请求 RailLog，保留快照日期和校验逻辑。

已有裁剪后的轨道数据可以用 `npm run data:connect -- INPUT.json src/data/connected.json` 重新生成连续路径。输入包含 `cities`、`routes` 和 `geometry`。数据出处和许可见网站的「数据说明」。

## GeoJSON 导出

完整构建会生成 `dist/rail-lines.geojson`。也可以单独执行 `npm run data:geojson`，或用 `npm run data:geojson -- <输出文件>` 指定路径。

导出文件是采用 WGS 84 经度、纬度顺序的 GeoJSON `FeatureCollection`，可在 QGIS 等 GIS 工具中打开。每条线路按轨迹质量输出一到两个要素，几何类型为 `LineString` 或 `MultiLineString`。属性中含线路状态、站名顺序、时速、年份和参考链接。可按 `status` 筛选运营、在建、规划线路，再按 `quality` 区分已匹配轨迹（`matched`）和示意连接（`schematic`）。

GeoJSON 支持独立使用线路几何。站点快照、车次轨迹分片和地图的现有数据读取继续采用工程内的 JSON 格式。
