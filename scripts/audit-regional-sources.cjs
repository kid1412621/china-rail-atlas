"use strict";
const data = [
  require("../sources/official.json"),
  require("../src/data/rail.json"),
  require("../src/data/network.json"),
  require("../src/data/construction.json"),
  require("../src/data/planning.json"),
];

// These domains identify the authority hosting a source, not the jurisdictions
// the railway crosses. National authorities and news sites are excluded.
const regions = [
  ["北京", ["beijing.gov.cn"]],
  ["天津", ["tj.gov.cn"], ["tjftz.gov.cn"]],
  ["河北", ["hebei.gov.cn"], ["xiongan.gov.cn"]],
  ["山西", ["shanxi.gov.cn"], ["jccq.gov.cn"]],
  ["内蒙古", ["nmg.gov.cn"], ["baotou.gov.cn"]],
  ["辽宁", ["ln.gov.cn"], ["panjin.gov.cn", "yingkou.gov.cn"]],
  ["吉林", ["jl.gov.cn"]],
  ["黑龙江", ["hlj.gov.cn"]],
  ["上海", ["shanghai.gov.cn"]],
  ["江苏", ["jiangsu.gov.cn"], ["nantong.gov.cn", "suzhou.gov.cn"]],
  [
    "浙江",
    ["zj.gov.cn", "zjzwfw.gov.cn"],
    [
      "hzzx.gov.cn",
      "hangzhou.gov.cn",
      "jj.gov.cn",
      "yueqing.gov.cn",
      "sanmen.gov.cn",
      "zjtz.gov.cn",
      "hangzhou-zwynet-d01-a.internet.cloud.zj.gov.cn",
    ],
  ],
  ["安徽", ["ah.gov.cn"], ["ahsz.gov.cn"]],
  ["福建", ["fujian.gov.cn", "fj.gov.cn"]],
  ["江西", ["jiangxi.gov.cn"], ["ganzhou.gov.cn", "jdz.gov.cn"]],
  ["山东", ["shandong.gov.cn"], ["qingdao.gov.cn"]],
  ["河南", ["henan.gov.cn"], ["zhengzhou.gov.cn", "zzhkgq.gov.cn"]],
  ["湖北", ["hubei.gov.cn"], ["wuhan.gov.cn", "ezhou.gov.cn"]],
  ["湖南", ["hunan.gov.cn"], ["hengyang.gov.cn"]],
  [
    "广东",
    ["gd.gov.cn"],
    [
      "gz.gov.cn",
      "hp.gov.cn",
      "sz.gov.cn",
      "szss.gov.cn",
      "dg.gov.cn",
      "jiangmen.gov.cn",
      "doumen.gov.cn",
    ],
  ],
  ["广西", ["gxzf.gov.cn"]],
  ["海南", ["hainan.gov.cn"], ["sanya.gov.cn"]],
  ["重庆", ["cq.gov.cn"]],
  [
    "四川",
    ["sc.gov.cn"],
    ["chengdu.gov.cn", "dazhou.gov.cn", "guang-an.gov.cn", "zgnj.gov.cn"],
  ],
  ["贵州", ["guizhou.gov.cn"], ["kaiyang.gov.cn", "yp.gov.cn"]],
  ["云南", ["yn.gov.cn"], ["baoshan.gov.cn", "ynjc.gov.cn"]],
  ["西藏", ["xizang.gov.cn"], ["motuo.gov.cn"]],
  ["陕西", ["shaanxi.gov.cn"], ["xa.gov.cn"]],
  ["甘肃", ["gansu.gov.cn"], ["lzxq.gov.cn", "shandan.gov.cn"]],
  ["青海", ["qinghai.gov.cn"], ["geermu.gov.cn"]],
  ["宁夏", ["nx.gov.cn"]],
  ["新疆", ["xinjiang.gov.cn"]],
  ["香港", ["gov.hk"]],
  ["澳门", ["gov.mo"]],
  ["台湾", ["gov.tw"]],
];

const sources = new Map();
function collect(entry) {
  if (typeof entry === "string" && /^https?:\/\//.test(entry)) {
    const url = new URL(entry);
    const key = url.hostname + url.pathname + url.search;
    if (!sources.has(key)) sources.set(key, url.href);
  } else if (entry && typeof entry === "object") {
    Object.values(entry).forEach(collect);
  }
}
data.forEach(collect);
const byDomain = (domains) =>
  [...sources.values()].filter((url) => {
    const { hostname } = new URL(url);
    return domains.some(
      (domain) => hostname === domain || hostname.endsWith("." + domain),
    );
  });

const rows = regions.map(([region, provincial, local = []]) => {
  const localSources = byDomain(local);
  return {
    region,
    provincial: byDomain(provincial).filter(
      (url) => !localSources.includes(url),
    ),
    local: localSources,
  };
});
const direct = rows.filter(({ provincial }) => provincial.length).length;
const localOnly = rows.filter(
  ({ provincial, local }) => !provincial.length && local.length,
).length;
const missing = regions.length - direct - localOnly;

console.log("# 省级行政区线路来源盘点");
console.log(
  "\n按当前线路数据中的来源网址去重。统计的是资料发布方，涵盖省级政府及部门和地方政务网站。中央部门、媒体、运营商和地图资料另计。该表记录已引用的来源，不涉及逐条链接的可用性和站点、线路收录完整性。",
);
console.log(
  `\n共 ${regions.length} 个行政区。有省级或对应层级政府来源的 ${direct} 个，仅有地方政务来源的 ${localOnly} 个，未记录该地政府线路来源的 ${missing} 个。`,
);
console.log("\n| 行政区 | 省级或对应层级来源 | 地方政务来源 |");
console.log("| --- | --- | --- |");
function cell(urls) {
  if (!urls.length) return "—";
  const byHost = new Map();
  for (const url of urls) {
    const { hostname } = new URL(url);
    if (!byHost.has(hostname)) byHost.set(hostname, []);
    byHost.get(hostname).push(url);
  }
  return `${urls.length} 份 · ${[...byHost]
    .map(([host, entries]) =>
      entries.map((url, i) => `[${i ? i + 1 : host}](${url})`).join("、"),
    )
    .join(" · ")}`;
}
for (const { region, provincial, local } of rows) {
  console.log(`| ${region} | ${cell(provincial)} | ${cell(local)} |`);
}
