# AIToolbox 国内外双可达部署方案

> 前提：站点为 Vite 纯静态产物（`dist/`，563 预生成页）；域名已完成 ICP 备案；目标 = 一个域名、大陆+海外都可达且快。
> 制定时间：2026-12-04

---

## 架构选型

### 方案 A（推荐）：EdgeOne Makers 单平台「全球含大陆」
```
用户 ── DNS ── EdgeOne 边缘网络（3200+ 节点，含大陆节点）
                 └── 同一份构建产物（GitHub push → 自动构建）
```
- 一套平台、一条流水线、一个域名，加速区域选「全球（含中国大陆）」
- 域名侧无 DNS 分流，证书自动签发续期
- 免费起步（免费档流量/请求不限量、无 SLA），变现后 $10/月专业版（200GB + SLA）

### 方案 B（备用/兜底）：双平台 + DNS 按线路分流
```
境内线路 → 阿里云 OSS+CDN（或腾讯云 CloudBase 静态托管）
境外线路 → Vercel
```
- 优点：不把鸡蛋放一个篮子；缺点：两条流水线、两份证书、DNS 分流维护
- 建议形态：主力走方案 A，Vercel 挂同仓库当灾备镜像（免费挂着不切流量）

**结论：主 A 备 B。** 纯静态站单平台收益最大，B 只作为 EdgeOne 政策/额度突变时的切换预案。

---

## 前置条件（唯一长流程先启动）

| 事项 | 动作 | 耗时 |
|---|---|---|
| 备案接入腾讯云 | EdgeOne 大陆加速要求备案接入在腾讯云；若备案在别家，腾讯云控制台提「新增接入」 | 3–7 个工作日（等待期不影响开发） |
| 腾讯云账号实名 | 中国站 EdgeOne Makers 用腾讯云账号 | 即时 |

---

## 上线前必须补的短板（上线后补 = 白烧流量）

| 项 | 为什么 | 工时 |
|---|---|---|
| SEO 补弹：sitemap.xml / robots.txt / canonical + 工具名与描述以静态正文写进预生成页 body | 百度不吃 CSR，SPA 空壳页基本不收录；Google 也吃静态正文 | 8–20h |
| 中文版 `/zh/` 路由 + catalog 字典（name_zh/description_zh） | 国内用户不逛英文工具站；hreflang 同时喂 Google 双语收录 | 40–80h |
| vendor 依赖固化 + CI `--ignore-scripts` | 已完成（第一阶段任务） | ✅ |

两条线并行：备案接入审批 ∥ 代码改造。真正卡节奏的是 i18n。

---

## 部署步骤（半天）

1. 腾讯云控制台开通 EdgeOne（选含大陆加速的套餐档），站点加备案域名
2. EdgeOne Makers 关联 GitHub 仓库 `SnailStudioX/…`：
   - 构建命令 `npm run build`，输出目录 `dist/`
   - 环境变量 `SITE_URL=https://<域名>`（sitemap/canonical 生成需要）
3. 加速区域：全球（含中国大陆）；HTTPS：托管证书自动签发
4. CI 校验：push 后自动构建；`npm ci --ignore-scripts`（vendor 的 file: 依赖已固化）
5. Vercel 侧同仓库建灾备项目（海外线，暂不接流量）

可选提效：用官方 Deploy MCP（`npx @edgeone/makers-mcp@latest --region china`）在 Claude Code 里一句话部署/更新，作为 CI 之外的快捷通道。

---

## 验收标准（国内可达性是实测出来的）

- [ ] itdog.cn / 17CE：电信/联通/移动 × ≥10 城市，成功率 100%，TTFB < 100ms（大陆）
- [ ] 海外抽查（HK/US/EU）TTFB < 300ms
- [ ] `curl -I https://<域名>/tools/<xxx>/` 大陆线路返回 200 且命中缓存
- [ ] 百度站长平台：抓取诊断能看到 body 里的静态正文；提交 sitemap + 主动推送
- [ ] Google Search Console：提交 sitemap，563 页收录基线建立
- [ ] 抽查 5 个工具页在大陆手机 4G 真实打开（功能可用，不只加载成功）

---

## 费用估算

| 阶段 | 月成本 |
|---|---|
| 冷启动（免费档） | ¥0 |
| 有流量变现后（专业版 $10，200GB） | ~¥72 |
| 超 200GB 后 | 后付费，或升商业版 |
| 对照：OSS+CDN 纯按量 | ~0.24 元/GB，日 1 万 PV ≈ ¥100–200 |

---

## 后续扩展（同生态顺滑升级，不迁移）

1. **API**：EdgeOne Cloud Functions（免费 100 万次/月）起步 → 重计算迁 CloudBase 云函数（900s 超时）
2. **MCP server**（546 工具开放给 agent）：engine 全 JS/WASM，Node 直接复用；上架腾讯云 MCP 广场免费托管+国内分发；有状态会话用 CloudBase 云托管容器
3. **变现闭环**：CloudBase 认证 + 微信支付（API key / 订阅）

## 风险与对策

| 风险 | 对策 |
|---|---|
| EdgeOne 免费档无 SLA | 上量后 $10 专业版；Vercel 灾备镜像常备 |
| 大陆线路政策/额度突变 | 方案 B 预案：DNS 一键切 OSS 镜像（dist/ 同源） |
| 百度收录慢（新站 1–3 个月） | 主动推送 + 站长平台申诉配额；先靠 Google 起量 |
| i18n 工期膨胀 | 先只上「中文工具名+描述」薄版（SEO 级），UI 全量汉化第二期 |
