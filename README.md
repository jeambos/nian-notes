# 念（Nian）

> 一册随时间自然生长的极简纯文字思考笔记，运行在 **Cloudflare Workers + Static Assets + Cloudflare D1** 之上，零前端构建工具。

---

## 设计理念

- **每次下笔都是全新白纸**：书写页（`/nian/write/`）不展示历史文章，减少分心；想写一句或一口气写下多段不同主题皆可。
- **标签即长文**：无标题短文按标签聚合，每个标签页就像一篇随时间自然生长的散文，默认按时间从旧到新阅读。
- **极简行内排版**：仅支持 `**粗体**`、`*斜体*` 与 `` `行内引文` `` 三种行内样式，抛弃复杂长文排版元素。
- **移动端离线秒开**：`/nian/write/` 支持添加到手机桌面（PWA），本地 Cache-First 秒开直写，输入过程实时在本地与云端静默双备份单草稿。
- **克制纸墨文具美学**：日间暖纸白 `#faf9f5` / 夜间暖炭墨 `#191816`，内置 36 枚 MIT 原创纸墨风 SVG 表情，每位作者可自由挑选 9 枚（3×3）常用表情。

---

## 核心特性

- **多维度公开阅读（`/nian/`）**
  - 主题（`/nian/`、`/nian/:tag`）、日期（`/nian/dates/`）、作者（`/nian/authors/`）、星标（`/nian/stars/`）与个人私藏（`/nian/bookmarks/`）。
  - 语义化 SSR 预渲染 + 边缘缓存 + `.txt` / `.md` 纯文本直读视图 + RSS 2.0 订阅源（`/nian/feed.xml`、`/nian/:tag/feed.xml`）。
  - 可折叠字体字号栏（黑 / 宋 / 楷 + 4 档字号 + 段落首行缩进 + 夜间模式），支持原位纸感编辑与引用回复。
- **三步流离线书写（`/nian/write/`）**
  - 纸质细圆点画布，自由撰写 → 贴标签（单次换行自动合并分段，空行拆分为多条）→ 发表确认。
  - 仅在 `/nian/` 作用域内注册 Service Worker（`/nian/sw.js`），零前端构建即可秒开与静默更新。
- **私人小圈子与后台可视化定制（`/nian/write/settings/`）**
  - 默认 12 人私人上限与 12 种低饱和度文具风代表色（二次开发调大上限超过 12 自动开启颜色复用）。
  - 支持关闭注册 / 邀请链接注册 / 开放注册，管理员可重置临时密码、停用或归档移除成员。
  - 在线定制站名、简介、访客横幅、页脚、全站私密模式、上传多格式 Logo / 应用图标 / 自定义表情（支持 SVG / PNG / WebP / JPG / GIF，存入 D1，**无需额外开通 R2**）。
  - 支持 Markdown / JSON 导出与幂等 JSON 导入恢复，以及可选的定时邮件周报（Resend）。
  - 预留短信验证码与微信扫码登录/注册扩展钩子（`functions/_lib/extensions/auth-hooks.js`），方便站长按需自行接入。

---

## 快速部署（Cloudflare Workers + D1）

### 前置准备
- Node.js >= 20
- 一个免费的 Cloudflare 账号与已登录的 Wrangler CLI（`npx wrangler login`）

### 部署步骤

1. **准备配置文件**
   ```bash
   cp wrangler.example.jsonc wrangler.jsonc
   # 如需修改默认站名、域名、时区或可见性，可直接编辑 site.config.js
   ```

2. **创建 D1 数据库并填写 `database_id`**
   ```bash
   npx wrangler d1 create nian-db
   ```
   将命令行输出的 `database_id` 填入 `wrangler.jsonc` 的 `d1_databases[0].database_id`。

3. **初始化数据库表结构**
   ```bash
   npx wrangler d1 execute nian-db --remote --file=./schema.sql
   ```

4. **打包静态资产并部署**
   ```bash
   node scripts/prepare-deploy.mjs
   npx wrangler deploy
   ```

5. **首次初始化管理员账号**
   - 部署完成后打开 `https://<你的域名>/nian/write/`，按页面引导创建首位管理员账号。
   - 登录后进入 `/nian/write/settings/`，即可在线上传 Logo、应用图标、调整表情风格与隐私策略。

---

## 可选环境变量与 Secrets

可参考 `.dev.vars.example` 通过 `npx wrangler secret put <KEY>` 配置：

- `SESSION_SECRET`：会话签名密钥（不填会自动在 D1 中生成并持久化 256 位随机密钥）。
- `RESEND_API_KEY` / `RESEND_FROM`：启用邮箱验证码登录与每周定时周报。
- `WX_APPID` / `WX_APPSECRET`：启用微信内置浏览器分享卡片 JS-SDK 签名。

---

## 本地开发与测试

```bash
# 运行全部自动化测试（零外部依赖，使用 Node 内置 node:test + node:sqlite）
node --test tests/*.test.mjs

# 准备干净的静态资产并校验版本号一致性
node scripts/prepare-deploy.mjs

# 本地启动预览
npx wrangler dev
```

---

## 扩展接口（短信 / 微信扫码注册）

项目默认保持零第三方强依赖，并在 `functions/_lib/extensions/auth-hooks.js` 中预留了标准化扩展接口：
- 短信发送与校验：`POST /nian/api/auth/sms/send`
- 微信扫码会话、轮询与回调：`POST /nian/api/auth/wechat/qr`、`GET /nian/api/auth/wechat/poll`、`GET|POST /nian/api/auth/wechat/callback`

实现对应钩子并声明 `capabilities` 后即可无缝接入，未实现时默认返回 `501 NOT_IMPLEMENTED` 且前端保持零噪音。

---

## License

[MIT](./LICENSE)
