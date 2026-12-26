# jon.observer Twikoo 2.0 评论后端（Cloudflare Workers + D1）

将 [Twikoo 2.0](https://github.com/twikoojs/twikoo) 官方 Cloudflare 适配器（`@twikoojs/cloudflare`）部署到自定义域名 `https://comment.jon.observer`，配合前端懒加载使用。

## 首次部署步骤（约 3 分钟）

1. **登录 Wrangler（如尚未登录）**
   ```bash
   cd workers/twikoo
   npx wrangler login
   ```

2. **创建 Cloudflare D1 数据库**
   ```bash
   npx wrangler d1 create jon-observer-twikoo
   ```
   把命令行输出的 `database_id` 填到本目录 [wrangler.jsonc](wrangler.jsonc) 的 `d1_databases[0].database_id`。

3. **初始化 D1 表结构（可选，首次请求也会自动建表）**
   ```bash
   npx wrangler d1 execute jon-observer-twikoo --remote --file=./schema.sql
   ```

4. **构建并部署 Worker**
   ```bash
   chmod +x deploy.sh
   ./deploy.sh
   ```
   > `deploy.sh` 会在 `/tmp` 中拉取 `twikoo@2.0.22` 构建 `@twikoojs/cloudflare`，把产物放到已被 `.gitignore` 忽略的 `.build/dist/` 后调用 `wrangler deploy`，不会把 9 MB 编译产物带进博客仓库。
   > 如上游 `package.json` 限制 Node 版本，建议用 `nvm install 26 && nvm use 26` 或通过脚本中的 `--ignore-engines` 构建。

5. **验证上线**
   访问 `https://comment.jon.observer`，看到 `{"code":100,"message":"Twikoo 云函数运行正常…"}` 即完成。

---

## 推荐的极简管理面板配置

部署完成后，打开任意文章页滚至文末评论区，点击右上角齿轮图标首次设置**管理员密码**，然后建议按本站极简风格配置：

- **基本设置**
  - `REQUIRED_FIELDS`：`nick`（**强烈建议修改**：Twikoo 默认是 `nick,mail` 强制填邮箱，改为 `nick` 后邮箱与网址均为选填，大幅降低留言门槛）
  - `BLOGGER_EMAIL`：填入你的邮箱（用于识别「博主」身份徽章）
  - `SHOW_UA`：`false`（关闭浏览器/系统徽章，保持书页克制感）
  - `SHOW_REGION`：`false`（按需开启或关闭 IP 属地）
  - `SHOW_IMAGE`：`false`（若不开放评论传图，关闭更干净且零图床维护）
  - `SHOW_EMOTION`：`false`（按需关闭表情包按钮）
  - `COMMENT_PLACEHOLDER`：`留下一句想法……`
- **反垃圾（Cloudflare Workers 适配说明）**
  - Workers 上 Akismet 与腾讯云审核不可用；推荐配 **Cloudflare Turnstile**（免费，在 Cloudflare 控制台新建 Turnstile 拿到 Site Key / Secret Key 填入 Twikoo 面板）或设置 **IP 频控** / **先审后发**。
- **邮件通知（Cloudflare Workers 适配说明）**
  - Workers 上直连 SMTP 不可用，若需邮件提醒请使用 **Resend / SendGrid / MailChannels** 的 HTTP 通道：在面板中将 `SMTP_SERVICE` 设为 `Resend`、`SMTP_PASS` 填 API Key、`SMTP_USER` 填任意非空值、`SENDER_EMAIL` 填已验证的发件域名邮箱。
- **隐私隐藏后台入口（可选）**
  - 设置 `HIDE_ADMIN_CRYPT` 暗号后，评论区右上角齿轮会自动隐藏，只在评论框输入暗号时显现，页面更纯净。

## 后续升级

只需把 `_config.yml` 中的 `twikoo.version` / `cdn` / `fallback_cdn` 更新到新版本，再执行：

```bash
cd workers/twikoo
TWIKOO_VERSION=2.0.xx ./deploy.sh
```
