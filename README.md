# 折跃 · Riftfolio

一个中文英雄联盟对局研究平台。以分路为单位观察玩家成长，从版本改动追到具体对局，在 BP 沙盘中保留方案再改选一手。

首版 v0.1.0 使用 TypeScript、React、Vinext（Next.js App Router 接口）、Drizzle 和 D1。开发环境的 D1 使用本地 SQLite 文件。需要 Node.js 22.13 或以上版本，推荐 Node.js 24。

## 本地运行

```sh
npm ci
npm run build
npm run db:local
npm run dev
```

打开终端显示的本地地址，默认端口 5173。首次构建生成本地 Worker 配置，`db:local` 在空库中执行首个迁移，已有数据库可以直接启动。Windows PowerShell 若限制脚本，可用 `npm.cmd`。数据库及开发缓存保存在忽略的 `.wrangler/` 中。请在本机回环地址使用开发实例。

## 试用路径

- 点右上角头像选择四个演示身份之一。每个身份有 300 场虚构记录。首次打开档案自动入库，重复进入按账号和对局外键去重。按 `/` 可搜索玩家、英雄名或拼音。
- 切换上单与辅助。所有对比都先按分路筛选，再按时间截取近 N 场与前 N 场。辅助概览展示每分钟视野。点击卡片切换趋势指标。
- 进入对局档案，按英雄、对位、版本、组队情况筛选。打开任意对局检查符文、购买时间和 10 分钟差值，再进入对线实验室比较不同基石或第一件大装。笔记会按演示账号、研究对象、位置、英雄、对手及版本保存。
- 在英雄研究中查看补强建议。按个人英雄池缺少的标签选出优先练习项，用标签集合的交并比寻找操作风格接近的替代项。
- 打开 BP 沙盘，载入示例局，确认一手并保留为方案 A。撤销、预选另一个英雄，比较首次分歧处的潜在回应。按历史中的任意图标可以退回该手前，保存进度后重新进入。
- 进入版本动态，按英雄、装备或符文查看调整。展开同分路回看，以自己使用和作为对手分组，对比相邻版本的战绩并查看样本。

## 数据与模型

- 演示身份由本地选取。登录和组排数据通过确定性样本模拟，未接游戏账号授权、官方战绩 API 或进程。数据源入口位于 `app/api/profile/route.ts`。本地笔记使用浏览器随机 ID，托管环境使用站点登录身份隔离。演示身份切换仅用于体验，不具备游戏账号验证能力。
- 国服公告来自腾讯公开网页。站点打开时和每隔 15 分钟检查版本列表，解析最新四篇符合格式的公告，将识别出的英雄、装备、符文等条目写入版本库。上游不可达时保留缓存和手工精选摘要。关闭网页期间可由自部署环境定时请求 `GET /api/patches`。公告格式变化可能影响解析，原文链接保留在页面上。
- 位置、强势期、阵容能力和分路推荐采用人工规则。候选会考虑可行分路、能力覆盖、对手威胁与个人使用场次。阵容估值由双方覆盖分差经过双曲正切变换得到，限于 30% 至 70% 范围，未用实战数据校准。小样本对比仅供观察。历史装备样本约定第三个购买事件为第一件大装，真实数据接入时需要基于合成关系、出售和撤销事件重新识别。
- 成长画像是便于比较的相对分数，维度计算在 `app/Overview.tsx`。全部评分均可本地运行，无需大模型密钥。

## 开发与回溯

```sh
npm test
npm run typecheck
npm run build
```

- `domain/` 包含英雄目录、角色标签、对局计算、BP 算法和公告解析。测试放在 `tests/`。
- `app/` 包含个人概览、英雄研究、对局档案、BP、版本页和 API。数据表在 `db/schema.ts`，修改后运行 `npm run db:generate`，检查并提交新的 SQL 和快照。新迁移需要按序应用，保留历史迁移。
- 从 `main` 创建独立功能分支，提交 PR，附上验证结果、界面变化以及数据库影响。代码回看可使用 `git switch --detach v0.1.0`。代码标签不包含个人记录，数据库应单独备份。

## 许可和来源

本仓库原创代码采用 [MIT](LICENSE) 许可。项目使用[腾讯英雄目录](https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js)整理名称与检索数据，通过腾讯和 Riot 的静态资源地址显示头像、装备、符文。联网失败时图片会降级显示。第三方内容和商标的权利归其各自所有者，使用及商业发布请核对 [Riot 开发者政策](https://developer.riotgames.com/docs/lol) 及适用的资源许可。

Riftfolio is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
