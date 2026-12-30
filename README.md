# 折跃 · Riftfolio

一个中文英雄联盟对局研究平台。以分路为单位观察玩家成长，从版本改动追到具体对局，在 BP 沙盘中保留方案再改选一手。

v0.2.0 使用 TypeScript、React、Vinext（Next.js App Router 接口）、Drizzle 和 D1。开发环境的 D1 使用本地 SQLite 文件。需要 Node.js 22.13 或以上版本，推荐 Node.js 24。

## 本地运行

```sh
npm ci
npm run build
npm run db:local
npm run dev
```

打开终端显示的本地地址，默认端口 5173。普通启动只提供访客功能，连接游戏请按下节启动。首次构建生成本地 Worker 配置，`db:local` 在空库中执行首个迁移，已有数据库可以直接启动。Windows PowerShell 若限制脚本，可用 `npm.cmd`。数据库及开发缓存保存在忽略的 `.wrangler/` 中。请在本机回环地址使用开发实例。

## 查看战绩

网页和本机应用共用「搜索召唤师 ID」。可以一次粘贴 `玩家名#01234`，编号保留前导零，也支持英文和数字混合。输入完整 ID 后选择大区并查询。只有明确点选演示玩家才显示虚构战绩。真实战绩页显示近期胜负、英雄、KDA、队列、时长和日期。胜率只统计当前可见的对局。

| 使用方式 | 启动方式 | 可用范围 |
| --- | --- | --- |
| 网页独立查询 | 在网页选择线上大区 | 不要求本机登录，需先为相应大区配置公开数据源 |
| 网页连接助手 | 在运行游戏的电脑上执行 `npm run companion`，然后在[正式站](https://riftfolio.cyc200624.workers.dev/)点「连接本机助手」 | 该网页需先发布支持助手的版本。连接后自动检测游戏登录，并可查询本机所在区 |
| 独立构建联调 | 启动下文的独立预览，再在另一个终端执行 `npm run companion:preview` | 只允许 [127.0.0.1:8787](http://127.0.0.1:8787/) 配对 |
| 本机应用开发模式 | 完成上文初始化，关闭占用 5173 的开发服务后执行 `npm run dev:league` | 通过[本机页面](http://127.0.0.1:5173/)直接检测，无需另启助手。当前使用浏览器作为应用界面 |

### 本机连接与保留规则

- 在项目根目录运行 `npm run league:check` 可以单独验证客户端是否可读。诊断只输出连接状态、对局阶段、头像是否可用、场数和摘要校验结果，不显示玩家身份，不写战绩文件。
- Windows 下先检查游戏进程所在目录。若进程路径不可见，再通过系统注册的安装目录定位。部分 WeGame 客户端的 `lockfile` 为空，这时会尝试 [League Connect](https://www.npmjs.com/package/league-connect) 的标准连接方式。只有助手或本机开发模式会访问该接口。若存在多个客户端，请先只保留目标客户端。可以通过 `RIFTFOLIO_LEAGUE_DIR` 指定包含 `lockfile` 的本机安装目录，避免选择其他安装副本。
- `permissions` 表示游戏客户端要求更高的 Windows 权限。优先以普通权限启动双方。若游戏必须以较高权限运行，只在确认代码可信后，在相应权限的终端运行独立助手，例如 `node --import tsx scripts/league/companion.ts --preview`。网站、浏览器和开发服务器均保持普通权限。助手不会自动提升权限。出现 `noSession` 时，请确认游戏已登录并且只有一个客户端实例。
- 助手仅监听 `127.0.0.1:17653`，每次启动生成新的连接码。确认窗口中显示的网页地址无误后输入本次连接码，按浏览器提示允许访问本地网络。仅支持同一台电脑。正式域名与本地预览分别配置在 `domain/lookup.ts`，更换域名时同步更新并重新构建。网页未配对时不会探测本机。请勿公开转发任何本机端口。
- 折跃页面运行期间约每 5 秒及重新聚焦时检测账号与对局阶段。登录后加载头像、资料和最多 20 场已结束对局。进入结算或从游戏直接返回大厅时立即重读。若最新一场尚未出现，依次等待 5、10、20、30 秒再试，发现新对局即停止快速重试。暂时返回空列表或旧数据时保留上次有效结果。
- 游戏进行中暂停常规战绩刷新。大厅及不支持阶段检测的客户端每两分钟检查一次，读取失败后约 30 秒再试。后台标签页的定时器可能受浏览器限制。点击「更新战绩」可以立即重读。战绩入库时间取决于客户端。
- 登录后搜索默认选择「本机所在区」，只按明确输入的完整 ID 查询公开战绩。查询其他玩家不会更换登录账号，点击「返回我的战绩」即可回去。
- 退出游戏后可在同一页面回看本人的最后一次成功记录。检测到重新登录会先清除旧记录再重新加载，即使账号相同。停止助手、断开连接、关闭或刷新页面会结束本次查看。账号、连接码与对局只留在内存中。浏览器里的笔记和 BP 存档另行管理。
- 本机数据通过 [League Client API](https://developer.riotgames.com/docs/lol#league-client-api) 只读访问，按固定路径读取公开资料、头像和近期对局。客户端接口会随版本及地区变化。拒绝读取隐私状态不明的其他账号，不推测匿名玩家身份，不把本机查询及游戏凭据传给网站服务器。无法读取时不会回退到虚构数据。

### 网页独立查询配置

`POST /api/players` 仅接受同源 JSON 请求。示例请求体为 `{"name":"玩家名","tag":"01234","region":"cn"}`。线上查询会把用户主动填写的 ID 发送至所选大区的数据服务。仅返回该玩家的公开摘要，不写入 D1，不返回原始 PUUID、完整对局或上游错误信息。未配置返回 503，未公开返回 403，找不到返回 404，限流返回 429，上游数据异常返回 502。

在 Worker 的**运行时**绑定中按需设置以下变量。令牌须作为 Secret 保存，避免填入前端变量、构建日志或 Git。仅配置已获授权的数据服务。对外开放前，按上游配额为 `POST /api/players` 配置限流。

- **国服**使用 `CN_MATCH_URL` 和 `CN_MATCH_TOKEN`。仓库只提供接入约定，尚无内置的国服线上供应商。经授权的数据适配服务需接收 HTTPS POST、Bearer 令牌和 `{"gameName":"玩家名","tagLine":"01234"}`。仅在可唯一定位且确认公开时才返回对局。若同名同编号仍有歧义，应拒绝返回。下面是接口示例，时间戳使用毫秒，时长使用秒。

```json
{
  "gameName": "玩家名",
  "tagLine": "01234",
  "privacy": "PUBLIC",
  "summonerLevel": 30,
  "games": [
    {
      "gameCreation": 1730440000000,
      "gameDuration": 1456,
      "gameType": "MATCHED_GAME",
      "queueId": 420,
      "championId": 22,
      "kills": 7,
      "deaths": 2,
      "assists": 13,
      "win": true
    }
  ]
}
```

- 私密资料返回 `privacy` 为 `PRIVATE`，省略 `games`。每次最多 20 条。适配服务负责排除私密及自定义对局。网页额外过滤非匹配对局及队列 0。
- **Riot 服务区**使用 `RIOT_API_KEY`。支持 `asia`、`sea`、`americas` 和 `europe`。通过 [Account-V1 和 Match-V5](https://developer.riotgames.com/apis/) 获取最近 10 个对局 ID，按参与者标识提取对应玩家。单次搜索最多 12 次上游请求，详情并发最多 3 个。公开服务需按 [Riot 密钥规则](https://developer.riotgames.com/docs/portal) 申请生产权限。此路径不用于国服查询。

## v0.2.0 验收路径

- 选择演示玩家后，首页先选分路，再切换个人和组排。个人战绩含组排，组排战绩是当前分路时间范围的子集。完整双方阵容与团队战绩待接入。
- 版本动态先展示加强、削弱、混合和调整。点击方向筛选，再展开条目。方向由数值规则推断，复杂机制可能漏判。公告和资料页共用英雄匹配规则。
- 英雄研究可选择同分路英雄对照。实线使用个人样本中前三件大装的完成时间中位数，缺少时使用默认时间。虚线只用默认时间。等级与强度由规则模拟。高亮区间按连续五分钟的平均领先值选择，差距不足一点时不高亮。
- 分段胜率按同分路、同英雄的结束时长统计。对线实验室的额外筛选仅作用于实验室和下方列表。

## 试用路径

- 连接后可从搜索框打开四个演示玩家之一。每个演示玩家有 300 场虚构记录，按需在页面生成。游客可直接按 `/` 搜索英雄名或拼音。
- 切换上单与辅助。所有对比都先按分路筛选，再按时间截取近 N 场与前 N 场。辅助概览展示每分钟视野。点击卡片切换趋势指标。
- 进入对局档案，按英雄、对位、版本、组队情况筛选。打开任意对局检查符文、购买时间和 10 分钟差值，再进入对线实验室比较不同基石或第一件大装。笔记会按演示账号、研究对象、位置、英雄、对手及版本保存。
- 在英雄研究中查看补强建议。按个人英雄池缺少的标签选出优先练习项，用标签集合的交并比寻找操作风格接近的替代项。
- 打开 BP 沙盘，载入示例局，确认一手并保留为方案 A。撤销、预选另一个英雄，比较首次分歧处的潜在回应。按历史中的任意图标可以退回该手前，保存进度后重新进入。
- 进入版本动态，按英雄、装备或符文查看调整。展开同分路回看，以自己使用和作为对手分组，对比相邻版本的战绩并查看样本。

## 数据与模型

- `scripts/league/` 读取本机资料和近期战绩，`domain/matchSession.ts` 处理登录、退出、保留和过期响应。公开接口 `/api/profile` 始终拒绝未经验证的战绩查询。演示数据与真实历史相互独立。
- 国服公告来自腾讯公开网页。站点打开时和每隔 15 分钟检查版本列表，解析最新四篇符合格式的公告，将识别出的英雄、装备、符文等条目写入版本库。上游不可达时保留缓存和手工精选摘要。关闭网页期间可由自部署环境定时请求 `GET /api/patches`。公告格式变化可能影响解析，原文链接保留在页面上。
- 位置、强势期、阵容能力和分路推荐采用人工规则。候选会考虑可行分路、能力覆盖、对手威胁与个人使用场次。阵容估值由双方覆盖分差经过双曲正切变换得到，限于 30% 至 70% 范围，未用实战数据校准。小样本对比仅供观察。历史装备样本约定第三个购买事件为第一件大装，真实数据接入时需要基于合成关系、出售和撤销事件重新识别。
- 成长画像是便于比较的相对分数，维度计算在 `app/Overview.tsx`。全部评分均可本地运行，无需大模型密钥。

## 公开部署准备

无需注册 Cloudflare 即可在本机验证独立的 Workers + D1 构建。安装依赖后，在项目根目录执行以下命令。

```sh
npm run build:standalone
npm run db:standalone
npm run preview:standalone
```

访问 [独立预览](http://127.0.0.1:8787/)。以上命令只操作本机，迁移可重复执行，使用独立目录 `.wrangler/standalone`。两个构建命令共用 `dist/`，切换模式时请重新构建。

- 独立版关闭 Sites 身份读取，Worker 不直接接触游戏客户端，游客可直接使用公开页面。笔记、收藏及 BP 存档保存在当前浏览器，`/api/records` 拒绝外部请求。本机登录检测按上文通过助手单独连接。
- 数据库访问集中在 `db/repository.ts`。独立部署时需要创建名为 `riftfolio-db` 的 D1 数据库，将其 UUID 设置为构建环境变量 `RIFTFOLIO_D1_ID` 并重新构建。未设置时仅使用本地占位 ID。远端迁移、正式发布及域名配置均需单独执行。不要把访问令牌写入仓库。

## 运行日志

在项目根目录执行 `npm run logs` 可按本地时间查看最近 50 条本机记录，只看警告和错误时用 `npm run logs -- --problems`。Windows PowerShell 如限制运行脚本，可用 `npm.cmd`。

| 运行方式 | 查看位置 |
| --- | --- |
| `npm run dev`、`npm run dev:league` | `logs/app.jsonl`，记录首页、已知 API 请求及本机模式下的客户端状态变化 |
| `npm run companion`、`npm run companion:preview` | `logs/companion.jsonl`，记录助手启动、配对访问失败、游戏状态变化及战绩查询结果码 |
| `npm run preview:standalone`、`npm start` | 启动预览的终端，Worker 输出带 `app: riftfolio` 的结构化事件 |
| Cloudflare 独立部署 | 部署此配置后在对应 Worker 的 [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) 中查看，按 `app`、`event`、`reason` 筛选 |

本机文件采用 JSON Lines 格式，时间戳为 UTC。每个文件达到 2 MiB 后轮换，保留当前文件和一份 `.1` 备份。需要实时查看时，可在 PowerShell 中执行 `Get-Content -LiteralPath .\logs\app.jsonl -Tail 20 -Wait`。文件轮换后重新执行。日志目录不提交到 Git，开发服务禁止直接下载。写入失败会在终端提示，不中断正常请求。强制退出进程可能没有停止事件。

常见记录可按以下方式判断。

- `league.profile` 返回 200 且原因为 `offline` 表示助手正常响应，尚未检测到游戏客户端。相同状态的连续轮询只记一次。
- `/api/players` 返回 503 且原因为 `provider_not_configured` 时，检查对应大区的数据源配置。502 表示上游服务或数据异常，429 表示限流。
- `/api/profile` 返回 401 表示公开接口固定拒绝访问。本人战绩由本机接口提供。
- `patch_fallback` 和 `patch_partial` 是 Worker 的公告降级提示。即使 HTTP 状态是 200，也可能使用了缓存或只更新了部分公告。

折跃只记录固定事件名、时间、级别、来源、状态码、耗时和预定义原因。应用日志排除请求参数、请求头、响应正文、原始异常、游戏身份、配对码和对局内容。助手窗口会单独显示本次连接码，请勿分享完整终端截图。独立部署配置关闭自动请求日志和追踪，保留应用日志。Cloudflare 自身附带的平台元数据、日志保留期限和额度以账户设置为准。

## 开发与回溯

`.github/workflows/review.yml` 在 PR 创建、更新、重新打开或转为可审查时执行类型检查、测试、常规构建、独立构建及各自的本地空库初始化。新提交会取消同一 PR 的过时检查。流程只读仓库，不合并或部署。


```sh
npm test
npm run typecheck
npm run build
```

- `domain/` 包含英雄目录、角色标签、对局计算、BP 算法和公告解析。测试放在 `tests/`。
- `app/` 包含个人概览、英雄研究、对局档案、BP、版本页和 API。数据表在 `db/schema.ts`，修改后运行 `npm run db:generate`，检查并提交新的 SQL 和快照。新迁移需要按序应用，保留历史迁移。
- 从 `main` 创建独立功能分支，提交 PR，附上验证结果、界面变化以及数据库影响。代码回看可使用 `git switch --detach <提交哈希>`。代码标签不包含个人记录，数据库应单独备份。

### 恢复旧代码

以 PR 合并提交或经确认的里程碑标签作为回溯点。页面和 `package.json` 里的版本号可能跨越多个 PR，不能唯一标识代码。先用 `git fetch github main --no-tags` 更新远端记录，再用 `git log --first-parent --oneline github/main` 找到目标提交。远端名按实际环境替换，普通克隆一般使用 `origin`。

- 只查看旧版可用 `git worktree add --detach ../riftfolio-review <提交哈希>`，在独立目录中安装该版本的依赖。不要让旧代码直接连接生产数据库。
- 需要撤销已合并的功能时，从最新 `github/main` 新建修复分支。对双亲合并提交先核实第一父提交是主线，再用 `git revert -m 1 <合并提交哈希>`。对单个普通提交用 `git revert <提交哈希>`。重新测试、建 PR 并按正常流程审查，保留原提交历史。
- 发布时记录 Git 提交、Worker 版本及数据库迁移编号。紧急情况下可在 [Cloudflare Workers 部署记录](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) 恢复兼容的旧版，随后同步 Git 修复。Worker 回滚不会还原 D1。涉及数据的恢复需要单独评估 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) 和回溯时间之后的新增记录。

## 许可和来源

本仓库原创代码采用 [MIT](LICENSE) 许可。项目使用[腾讯英雄目录](https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js)整理名称与检索数据，通过腾讯和 Riot 的静态资源地址显示头像、装备、符文。联网失败时图片会降级显示。第三方内容和商标的权利归其各自所有者，使用及商业发布请核对 [Riot 开发者政策](https://developer.riotgames.com/docs/lol) 及适用的资源许可。

Riftfolio is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
