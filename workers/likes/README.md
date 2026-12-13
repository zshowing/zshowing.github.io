# jon.observer 边缘 API Worker（Cloudflare Workers + KV）

统一支撑 `https://api.jon.observer` 上的两个轻量能力：
1. **免登录「喜欢」计数**（`GET/POST /likes`）
2. **首页 Threads 最近 3 条想法缓存与 Token 自动续期**（`GET /threads` + Cron Trigger）

免费额度（每日 10 万次 KV 读 / 1,000 次 KV 写）完全满足个人站需求。

---

## 一、获取 Threads 60 天长效 Token（一次性，个人用免审核）

1. 打开 [Meta for Developers](https://developers.facebook.com/) → **Create App** → 选择 **Other / Access the Threads API**（产品添加 **Threads API**），权限保留默认的 `threads_basic`。
2. 左侧 **App roles → Roles → Add People → Threads Tester**，填入你的 Threads 用户名；随后打开手机 **Threads App → 设置 → 账号 → 网站权限 → 邀请** 点击「接受」。
3. 回到 Meta 开发者后台 **Use cases → Threads API → Settings**（或 **API Explorer / Generate Token**），为你的测试账号生成短期 Access Token（1 小时有效），并记下 **Threads App Secret**。
4. 在本机终端执行一次换取 **60 天长效 Token**（替换两处占位符）：

```bash
curl -G "https://graph.threads.net/access_token" \
  --data-urlencode "grant_type=th_exchange_token" \
  --data-urlencode "client_secret=你的_THREADS_APP_SECRET" \
  --data-urlencode "access_token=刚生成的短期_TOKEN"
```

返回的 `access_token` 即为 60 天长效 Token。

---

## 二、Cloudflare 网页控制台更新与配置（约 2 分钟）

1. **新建专用 Threads KV 命名空间**：
   - 左侧 **Storage & Databases → Workers KV → Create**，名称填 `jon-observer-threads`。
2. **更新代码**：
   - 进入已有的 `jon-observer-likes` Worker → 点击 **Edit code** → 用本目录 [src/index.js](src/index.js) 完整覆盖 → **Deploy**。
3. **绑定专用 KV**：
   - 进入 **Settings → Bindings → Add → KV namespace**：
   - Variable name 填 **`THREADS_KV`**（全大写），KV namespace 选 `jon-observer-threads` → 保存。
4. **写入 Secret（切勿明文提交仓库）**：
   - 进入 **Settings → Variables and Secrets → Add**：
   - Type 选 **Secret**，Variable name 填 **`THREADS_ACCESS_TOKEN`**，Value 填刚拿到的 60 天长效 Token → **Deploy**。
   - （可选）再加一个普通 Text 变量 **`THREADS_USERNAME`**（不含 `@`），留空也会通过 `/v1.0/me` 自动获取。
5. **添加定时同步 Cron Trigger（推荐）**：
   - 进入 **Settings → Trigger Events → Cron Triggers → Add Cron Trigger**：
   - Cron 填 **`*/30 * * * *`**（每 30 分钟同步一次最新帖子，且每 15 天自动调 `refresh_access_token` 续期 60 天）→ 保存。
   - 即使不配 Cron，`GET /threads` 亦内置 SWR 后台刷新兜底。
6. **验证上线**：
   - 打开 `https://api.jon.observer/health` → 看到 `{"ok":true,"likes":true,"threads":true}`；
   - 打开 `https://api.jon.observer/threads` → 看到最新 3 条 Threads 想法 JSON 即大功告成。

> 注：公开 Threads 账号自动续期可长期免维护；私密账号受 Meta 策略限制，每 90 天需重新生成一次 Token 并覆盖更新 Cloudflare 里的 `THREADS_ACCESS_TOKEN` Secret（Worker 检测到 Secret 变更会自动切用新 Token）。

---

## 三、使用 Wrangler CLI 部署（可选）

```bash
cd workers/likes
npx wrangler secret put THREADS_ACCESS_TOKEN
npx wrangler deploy
```
