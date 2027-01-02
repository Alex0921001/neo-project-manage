# 项目管理 · 功能速查

项目管理插件为 **Agent 与人工** 双端提供项目全生命周期管理：项目集分组、树形任务、批注（便利贴）、文件资产（多级文件夹）、方案管理、需求管理、客户管理、知识库、字典管理、全文检索、临时任务。人工端在「项目管理」页面操作，Agent 端通过 74 个工具读写数据，两侧数据实时互通；增删改**只保留批量版**（单次传 1 条即单条用法；批量新建整体回滚、批量编辑删除逐条独立、部分失败不影响其他条）。

---

## 通用功能

### 核心模块

| 模块 | 能力 |
| --- | --- |
| 字典管理 | 左侧菜单「字典管理」独立页：左侧分类（增改删、上下移排序、明细条数；内置分类不可删可改名：项目集 project_set、常用命令 command_preset）、右侧明细表格（名称 / 值 / 备注 / 启停用 / 引用数 / 上下移 / 编辑删除，支持搜索）；同分类内名称与值唯一（值也可编辑）；明细被引用时禁止删除 |
| 设置页 | 设置分三个页签（界面 / 数据 / 版本信息）：界面内统一维护「状态分组配置」（分组顺序、显隐、每组数量、排序方式，改动即时保存）与「Tab 设置」（项目详情 tab 的顺序与显隐，仅全局一份，保存后应用到全部项目）；数据内为数据目录切换与数据导入导出；版本信息展示版本号、来源、前端构建时间、后端加载时间。项目列表右上角齿轮与项目详情 tab 右键菜单已移除 |
| 数据导入导出 | 设置页「数据」→「数据导入导出」：导出可选临时任务 / 项目（自动带任务、需求、方案、验证、备注、文件记录、审计、批注、评论、版本等）/ 客户 / 知识库文件 / 字典，打包为 zip 下载；导入 zip 按名称去重（同名跳过、新数据生成新 id 并重映射子表）；包内含知识库且未设根目录时弹窗：设根目录后写入，或放弃只导入其余数据 |
| 项目集 | 项目集下拉选项来自字典内置分类 project_set（停用项不出现在新建项目下拉，历史项目仍显示名称）；分组展示、筛选、排序不变；项目集增删改统一在字典管理页维护 |
| 代码仓库 | 左侧菜单「代码仓库」独立页：右侧上角刷新按钮；无登记时缺省页（图标+标题+描述+主按钮）；拖拽文件夹进页或点主按钮选目录 → 登记弹窗表格逐行填写 别名 / 项目集（单选）/ 关联项目（多选）/ 关联客户（多选）/ 备注，已登记路径标灰跳过；卡片只显 别名 + 项目集 + 路径，多列自适应不分页，右键菜单：打开文件夹 / 刷新 / 编辑 / 删除（只移登记不动磁盘）；点卡片右侧出详情列（全部字段 + 命令：名称/命令/备注，可增改删，执行时选 cmd 或 powershell，输出回显），git 仓库额外多一列「Git 提交」（时间轴式提交记录 + 拉取 + 提交 + 推送，提交 = add -A + commit）；代码仓库与项目、客户多对多（项目/客户表单可多选，项目详情只读展示，客户详情有「代码仓库」页签可跳转定位）；不提供 MCP 工具 |
| 项目 | 增删改查；成员、起止日期、状态流转（待开始 / 进行中 / 已完成 / 已取消）；归档与恢复；收藏置顶；删除时回退转化自该项目的临时任务 |
| 树形任务 | 父子孙多级结构，删除父任务**级联删除**子孙，转化来源的临时任务自动回退为已完成并清除转化标记；批量创建（≤50 条，中途失败整体回滚）；编辑支持改父任务；等级 P0~P5；里程碑旗帜标记；三种排序模式（默认可拖拽 / 时间 / 等级）；关键词搜索命中任务名 / 描述 / 批注内容 |
| 多级文件夹 | file_folders 无限层级树 + 文件归属；新建/重命名（同级重名校验）/ 拖拽换父级（防环）/ 删除真删除（递归删子孙夹+夹内文件登记，磁盘不碰）；拖拽防环禁用提示；左侧空白=根目录；框选（AABB 实时碰撞）+ Ctrl/Shift 多选 + Delete 批量删除；分割线可拖（双击复位）+ 文件夹/树宽持久化；hover 气泡；桌面拖入文件登记；右键打开文件夹 |
| 文件资产 | 资产化登记：大小、类型、摘要（digest）；路径失效防御（文件被移动/删除不报错）；上传与桌面文件选取；文件内容提取（txt/docx/pdf） |
| 方案 | 标题 + 富文本内容；状态流转与业务校验（已转任务冻结）；评论（增删改 + 引用）；版本管理（同方案版本对比）；详情弹窗可刷新（详情+评论）；一键转任务；文件导入（txt/md/docx）；反向展示满足的需求；**批量**：新建（整体回滚）/ 编辑与流转（冻结逐条生效，变更自动存版）/ 删除 |
| 需求 | 三态流转（待处理→已完成/已取消，冻结）；优先级 P0~P5；需求↔方案多对多双向挂载；评论（增删改 + 引用）；版本管理；筛选/搜索/分页/排序；**批量**：新建 / 编辑（仅待处理可改逐条生效）/ 状态流转 / 删除 |
| 统一评论 | 需求/方案共用 comments 表；增删改全量审计（删除带内容快照）；**批量**：同目标批量加评论 / 批量编辑 / 批量删除；划词引用评论：阅读模式选中文字 → 气泡【引用】→ 评论挂引用锚（Tiptap Mark 数据内锚），被引用文字高亮（虚线下划线 + 琥珀底），点高亮↔点评论双向定位，原文被删则退化为孤立评论（灰显）；删除评论同步摘除旧表同 id 行（修复迁移重放复活）；**Agent 引用自动补锚（V2.6.3）**：工具侧只传 quoteText，后台自动在正文定位并包裹标注，与划词同效可点击定位，找不到时降级灰显；输入框可拖拽放大（提交复位）；评论面板宽度可拖拽（260~480，双击复位，localStorage 记忆）+ 可折叠 |
| 版本管理 | 需求/方案共用：每次保存内容实际变化自动存版（创建存 v1，保留最近 50 版）；版本历史弹窗任选两版对比（逐字段 + 块级 LCS + 字符级高亮，自写不引依赖）；还原 = 旧内容存为新版本（版本链不断）；版本可标记重要备注 |
| 验证模块 | 项目「验证」tab：验证卡列表（小卡片：名称/备注/关联任务·关联方案/进度条，每页 20 条）+ tab 行搜索框与筛选气泡（关联方案/关联任务，条件按项目持久化）→ 点卡片开弹窗：顶部基础信息区（方案/任务/备注/进度）+ 验证项清单（分类分组 + 打勾落库）；新建/编辑走公共 FormDialog（名称 + 关联任务/方案多选 + 备注）；进度 = 卡内验证项完成度；增删改/勾选全量审计；**批量**：建卡 / 单卡批量灌检查项 / 批量编辑 / 批量勾选退回（目标态幂等，逐条审计）/ 批量删项删卡 |
| tab 栏 | 7 tab 数据驱动 + 拖拽调序 + 右键设置；项目级 > 全局级 > 默认顺序；tab 顺序与显隐持久化 |
| 批注（便利贴） | 四类：`note` 备注 / `decision` 决策 / `risk` 风险 / `milestone` 节点；待确认 / 已确认两种状态；任务级与项目级筛选；批注管理大屏（可折叠任务树 + 全部任务视图 + 关键字搜索）；已完成任务冻结（不可挂载/修改，可删除） |
| 成员 | 全局成员表（name 唯一）；项目/任务人员下拉统一走成员体系，支持快捷新增与管理；历史人名自动聚合补录 |
| 里程碑步骤条 | 有里程碑的任务自动生成时间轴：项目起止端点 + 旗子节点 + 批注标签（前 10 字），popover 展示全部里程碑 |
| 审计追踪 | 所有写操作记录（创建/更新/删除，含新旧值）；行为 + 时间范围筛选；变更字段自动翻译成业务语言 |
| 日历 | 全项目 / 单项目任务日历弹窗：按任务起止日期聚合，点击任务跳转定位；全项目日历按当前选中项目集过滤，状态三档筛选（全部 = 待开始+进行中+已完成 / 未完成 = 待开始+进行中 / 已完成），始终排除已取消与已归档 |
| 备注 | 项目级备注，随项目详情查看与编辑（富文本） |
| 客户管理 | 客户档案（新建 / 编辑 / 删除，名称唯一，被项目引用时禁止删除）；客户明细弹窗（基础信息 + 文件 / 备注 / 项目三个 tab）；文件登记（系统文件选择窗多选登记，只存路径与元信息）；富文本备注（支持插图）；项目↔客户多对多关联与时间轴；头部 tab 带数量 |
| 知识库 | 顶部导航「知识库」tab：首次进入「添加知识库地址」选择文件夹作为根目录；直接读取该目录内容（不复制），仅展示文件夹与图片 / Word / txt / json / md / pdf / html；白板卡片展示完整文件名，文件夹居上、文件居下；支持返回上一级与面包屑；点击预览（图片 / PDF / HTML 沙箱 / md / txt / json / docx，解析时 loading）；右键菜单：新建知识点 / 打开文件 / 打开文件夹 / 复制路径；新建知识点弹窗（标题 + md/html 下拉 + 内容 + 取消/保存），保存直接写入当前目录 |
| 全文检索 | 三入口（项目内放大镜 / 项目集条放大镜 / Ctrl+F）；FTS5 中文检索（3 字以上 trigram，1~2 字模糊匹配）；结果按类型分组（项目/任务/批注/方案/需求/评论/验证项/临时任务/文件）卡片展示，命中词高亮，点击跳转原文；首次建索引有动效提示 |
| 详情弹窗导航 | 需求/方案/任务详情右上导航（上一条/下一条），点击列表行预览，编辑/删除在弹窗内 |
| 公共表单弹窗 | 新建/编辑项目集、项目、任务、备注统一使用 FormDialog（基于 FloatPanel）：可拖拽移动、右下角缩放、双击标题栏撑满整页；自带表单校验与统一 footer；富文本编辑区随弹窗大小自适应，小窗长表单可滚动 |
| 项目卡片 | 传真单风格：白纸底、装订孔 + 撕口虚线、横格下划线、衬线字体 + 等宽编号；固定四行项目描述区，成员单行省略 |
| 临时任务 | 项目集 Tab 栏最前的独立页签（传真单风格）：点击条目原位编辑（光标落在点击处），回车保存并唤出末尾新增框，清空内容回车/outside 即删；↑↓ 逐视觉行移动光标、首末行跨任务（仿 Word）；快捷气泡点击常驻（完成/转正式/删除，已完成行为退回/转正式/归档/删除）；转正式任务（选项目插入）；归档（后端分页 + 搜索高亮 + 删除）；正式任务/项目删除时自动回退转化标记；四态流转 active → done → archived，converted 平行路径；全局搜索可命中（含归档）；**批量**：随手记批量新增（整体回滚）/ 批量完成退回编辑 / 批量删除（归档态防呆） |
| 安全与校验 | 服务端 XSS 清洗（零依赖白名单）；非法成员 / 非法日期拒绝，日期越界软提示（warnings） |

### 会话关联

项目与会话的关联能力仍保留在数据侧（历史数据不丢），但 `link_project_session`、`unlink_project_session`、`list_project_sessions` 三个工具已下线，不再对 Agent 暴露。

### 临时任务（典型话术）

- 「帮我记一条临时任务：明天上午给王总发合同终稿」→ `create_quick_tasks`（items[{content}]）
- 「看下我现在有哪些未完成的临时任务」→ `quick_task_list`（status=active）
- 「把「给王总发合同」那条标记完成 / 退回」→ `update_quick_tasks`（action）
- 「把那条临时任务转成瑞联SIP的正式任务」→ `convert_quick_tasks`（id + projectId）
- 「临时任务里搜一下域名」→ `quick_task_list`（keyword）或 `search_all`（type=quick-task）
- 「这个验证卡的验证项都过了吗」→ `list_verification_items`（projectId+verificationId）；总进度看 `list_verifications`
- 「把验证项 [xxxx] 标记通过」→ `toggle_verification_items`
- 「方案的上一版改了什么」→ `list_versions` 查版本列表，可视化 diff 在弹窗中查看；「还原到上一版」→ `restore_versions`

### 批量操作（典型话术，V2.6.2）

- 「把这 5 条需求都标成已完成」→ `update_requirement_statuses`（items[{id, status}]）
- 「帮我把这几条随手记一次录进去」→ `create_quick_tasks`（items[{content}]）
- 「把攒的这些临时任务都标完成」→ `update_quick_tasks`（items[{id, action:"complete"}]）
- 「建一张发版验证卡，把这些检查项一次灌进去」→ `create_verifications` + `create_verification_items`（items[{content, category?}]）
- 「这轮验收全部验证项都打勾」→ `toggle_verification_items`（全部 done:true，幂等可重复执行）
- 「这条方案提三条修改意见」→ `add_comments`（targetType:plan + items）
- 「把这 10 条已废弃方案清掉」→ `delete_plans`（planIds[]，仅草稿/已废弃可删逐条生效）

### Agent 工具（74 个）

> 本版调整：增删改只保留批量版（单条工具全部隐藏，源码保留在 `tools/`）；已下线：审计查询、项目会话关联、项目文件与文件夹写操作、方案转任务、字典增删改（只留查询）、项目关联客户读写、`read_project_file`、`import_plan_files`、`verify_assertion_items`、版本管理。需求↔方案关联改用 `update_plans` 的 `requirementIds`（全量替换）；客户的文件/备注/项目清单已合并进 `get_customer`。验证模块合并：`list_verification_items` → `get_verification`（卡内验证项清单）,`toggle_verification_items` → `update_verification_items`（items[].done）,`clear_verification_group` → `delete_verification_items`（verificationId + category）。所有批量工具单次最多 50 条。

| 类别 | 工具 | 说明 |
| --- | --- | --- |
| 字典（只读） | `list_dict_categories` `list_dict_items` | 只保留字典查询；字典的增删改在页面「字典管理」维护，不对 Agent 开放 |
| 项目 | `list_projects` `get_project` `create_projects` `update_projects` `delete_projects` | 项目批量增删改查；update 支持归档/收藏；get 支持 `view=summary` 轻量模式；删除时回退来源临时任务 |
| 项目文件 | `list_project_files` `get_project_file` | 只读：文件资产清单 / 详情 |
| 任务 | `list_tasks` `get_task` `create_tasks` `update_tasks` `delete_tasks` | 树形任务批量增删改查（逐条独立）；`create_tasks`/`update_tasks` 支持 `planIds` 关联方案；list 支持 `nearDeadlineDays` 临近截止筛选 |
| 批注 | `list_annotations` `create_annotations` `update_annotations` `delete_annotations` `confirm_annotations` | 批注批量增删改查 + 批量确认（三范围）；已完成任务便利贴冻结 |
| 方案 | `list_plans` `get_plan` `create_plans` `update_plans` `delete_plans` `add_plan_comments` `update_plan_comments` `delete_plan_comments` | 方案全生命周期 + 评论批量 |
| 需求 | `list_requirements` `get_requirement` `create_requirements` `update_requirements` `delete_requirements` `update_requirement_statuses` | 需求批量增删改查 + 三态批量流转；需求↔方案关联走 `update_plans` 的 `requirementIds` |
| 统一评论 | `list_comments` `add_comments` `update_comments` `delete_comments` | 需求/方案共用一表：同目标批量加评论/批量编辑/批量删除；引用评论传 `quoteText` 即可，后台自动补锚 |
| 验证 | `list_verifications` `get_verification` `list_verification_categories` `create_verifications` `create_verification_items` `update_verifications` `update_verification_items` `delete_verifications` `delete_verification_items` `report_verification_result` `create_verification_categories` `rename_verification_categories` `delete_verification_categories` | 验证卡与验证项批量全生命周期 + 分类字典；`get_verification` 含卡内验证项清单（分类/内容/勾选/备注/评论/kind）；`update_verification_items` 可用 `done` 勾选/退回；`delete_verification_items` 可传 `verificationId`+`category` 按分组清空；进度按验证项完成度计算 |
| 客户 | `list_customers` `get_customer` `create_customers` `update_customers` `delete_customers` `add_customer_files` `delete_customer_files` `create_customer_notes` `update_customer_notes` `delete_customer_notes` | 客户档案 / 文件登记 / 备注批量增删改查；`get_customer` 一次性返回基本信息 + 文件清单（可按 ext / name 过滤）+ 备注 + 关联项目；客户被项目引用时禁止删除 |
| 临时任务 | `quick_task_list` `create_quick_tasks` `update_quick_tasks` `delete_quick_tasks` `archive_quick_tasks` `convert_quick_tasks` | 随手记全生命周期：批量新增/编辑/删除/转换；归档支持单条/批量/全部；`delete_quick_tasks` 传 `archivedAll=true` 可删全部归档 |
| 备注 | `create_notes` `update_notes` `delete_notes` | 项目备注批量管理 |
| 成员 | `list_members` `create_members` `update_members` `delete_members` | 全局成员批量管理 |
| 搜索 | `search_all` | 全类型全文检索：项目/任务/批注/方案/需求/评论/验证项/临时任务/文件名；FTS5 trigram + 高亮 snippet |

---

> 提示：已完成的任务便利贴冻结（不能挂载 / 修改 / 取消确认，可删除）；任务完成前需确认其全部便利贴。方案已转任务且任务存在时状态冻结。
