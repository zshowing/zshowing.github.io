# jon.observer Likes Worker（Cloudflare Workers + KV）

用于支撑全站日志、日常想法、摄影集与项目页的免登录「喜欢」计数。免费额度（每日 10 万次读 / 1,000 次写）完全满足个人站需求。

## 方式一：Cloudflare 网页控制台部署（无需安装 CLI，约 2 分钟）

1. **创建 KV 命名空间**：
   - 登录 Cloudflare 控制台 → 左侧 **Storage & Databases → Workers KV** → 点击 **Create**；
   - 命名空间名称填 `jon-observer-likes`。
2. **创建 Worker 并粘贴代码**：
   - 左侧 **Compute (Workers) → Workers & Pages → Create → Create Worker**；
   - 名称填 `jon-observer-likes`，点击 **Deploy** 后点 **Edit code**；
   - 用本目录的 `src/index.js` 完整替换默认代码并点击右上角 **Deploy**。
3. **绑定 KV 与自定义域名**：
   - 进入该 Worker 的 **Settings → Bindings → Add → KV namespace**：
     - Variable name 填 **`LIKES_KV`**（必须全大写一致）；
     - KV namespace 选刚建好的 `jon-observer-likes` → 保存。
   - 进入 **Settings → Domains & Routes → Add → Custom domain**：
     - 填入 **`api.jon.observer`** → Add domain（Cloudflare 会自动签发证书并写入 DNS，国内也可正常访问，不受 `*.workers.dev` 阻断）。
4. **验证接口**：
   - 浏览器打开 `https://api.jon.observer/health`，返回 `{"ok":true}` 即上线成功。

## 方式二：使用 Wrangler CLI 部署

```bash
cd workers/likes
npx wrangler login
npx wrangler kv namespace create LIKES_KV
# 将输出的 id 填入 wrangler.jsonc 的 kv_namespaces[0].id
npx wrangler deploy
```
