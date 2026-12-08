---
name: neo-project-manage
description: 项目管理插件的工具调用指南，先读它再调用任何项目/任务类工具。覆盖项目集、项目、树形任务、批注（便利贴）、方案、需求、统一评论、验证卡与验证项、临时任务、文件资产、成员、消息中心、审计日志、全文检索、版本快照的增删改查与批量范式。触发场景：查项目进度、建任务/子任务、加批注、写方案或需求、跑验证、记临时任务、生成项目总结与风险、出周报、做全文检索、还原历史版本。
---

# 项目管理工具调用指南

所有工具都在 `neo-project-manage` 这一个命名空间下，共 125 个，输入输出都是 JSON。

## 一、工具名是被宿主截断的，别靠名字认

宿主会把工具名压成「前 4 个字符 + 12 位哈希」，例如：

```
..._crea_f27b4a7cdd10   ← create_task
..._dele_aedda842c63c   ← delete_verification_item
```

`dele_` 底下有 24 个、`upda_` 23 个、`crea_` 18 个，后缀哈希不携带任何语义。所以：

1. **先按前缀判断动作类别，再按本文件第三节的表定位具体工具**：

| 前缀 | 动作类别 |
|---|---|
| `crea` | 新建（单条） |
| `add_` | 添加子项 / 追加评论 |
| `upda` | 更新、编辑、状态流转 |
| `dele` | 删除 |
| `list` | 列表 / 分页查询 |
| `get_` | 详情 / 配置 / 未读数 |
| `quic` | 临时任务（quick_task） |
| `togg` | 勾选 / 退回验证项 |
| `link` / `unli` | 关联 / 解除关联 |
| `repo` | Agent 回填验证证据 |
| `veri` | 数据断言验证 |

2. 拿不准时用 `tool_help` 查完整参数，**不要靠试错**：同名前缀下至少 10 个工具会返回完全不同的东西（一个给消息未读数、一个查项目、一个查任务）。
3. 中文关键词搜索比英文名可靠：搜「便利贴」「验证项」「临时任务」比搜 `annotation` 更准。

## 二、任何写操作之前先拿 ID

ID 不能猜，按这条链路走：

| 要什么 | 工具 | 必填参数 |
|---|---|---|
| 全部项目集 | `list_project_sets` | 无 |
| 项目列表 | `list_projects` | 无（可按 projectSetId / keyword / status 过滤） |
| 项目全貌 | `get_project` | `id`（传 `view=summary` 拿轻量视图，任务多时先用它） |
| 任务列表 | `list_tasks` | `projectId` |
| 单个任务 | `get_task` | `taskId`（全局查询，不需要 projectId） |
| 方案 / 需求详情 | `get_plan` / `get_requirement` | `planId` / `requirementId`（支持唯一短前缀，不必传 projectId） |
| 验证卡 | `list_verifications` → `get_verification` | `projectId` → `id` |

`get_task`、`get_plan`、`get_requirement`、`get_verification`、`get_project` 都支持全局 ID 或唯一短前缀，**不需要**先确认所属项目。

## 三、意图 → 工具

### 项目集与项目

| 意图 | 工具 | 必填参数 |
|---|---|---|
| 建/改名/删项目集 | `create_project_set` / `update_project_set` / `delete_project_set` | `name` / `id`+`name` / `id` |
| 建项目 | `create_project` | `name` |
| 改项目（含归档、收藏、状态、成员） | `update_project` | `id` |
| 删项目 | `delete_project` | `id` |
| 项目备注 | `create_note`（`projectId`+`content`）/ `update_note`、`delete_note`（`projectId`+`noteId`） | |
| 项目总结（会存档） | `summarize_project` | `projectId` |
| 历史总结 | `get_project_summaries` | `projectId` |
| 风险（只读，不存档） | `get_project_risks` | `projectId` |
| 跨项目风险汇总 | `list_project_risks` | 无（只统计非归档 + 进行中/待开始） |
| 问答编排（总结/风险/决策/时间线/文件/需求/方案） | `ask_project` | `projectId`+`scope` |
| 周报 / 阶段总结 | `generate_report` | `projectId`+`range`（thisWeek/lastWeek/last7days/custom） |
| 关联 / 解绑会话 | `link_project_session` / `unlink_project_session` | `projectId`+`sessionId` |

### 任务

| 意图 | 工具 | 必填参数 |
|---|---|---|
| 建任务 | `create_task` / `create_tasks` | `projectId`+`name` / `projectId`+`tasks` |
| 查任务 | `list_tasks` / `get_task` | 见第二节 |
| 改任务（改名/成员/日期/优先级/完成） | `update_task` / `update_tasks` | `projectId`+`id` / `projectId`+`tasks` |
| 删任务 | `delete_task` / `delete_tasks` | `projectId`+`id`（父任务级联删子任务） |

### 批注（便利贴）

| 意图 | 工具 | 必填参数 |
|---|---|---|
| 加批注 | `create_annotation` / `create_annotations` | `projectId`+`taskId`+`content` / 批量为 `items` |
| 列出 | `list_annotations` | 按 `taskId` 或 `projectId` |
| 改内容 / 类型 / 确认 | `update_annotation` / `update_annotations` | `projectId`+`taskId`+`annotationId` / `projectId`+`annotations` |
| 批量确认 | `confirm_annotations` | `projectId`（再给 `ids` 或 `taskId` 缩小范围） |
| 删除 | `delete_annotation` / `delete_annotations` | `projectId`+`taskId`+`annotationId` / `projectId`+`taskId`+`ids` |

### 方案、需求、评论

| 意图 | 工具 | 必填参数 |
|---|---|---|
| 建方案 | `create_plan` / `create_plans` | `projectId`+`title` / `items` |
| 查 / 改 / 删方案 | `get_plan`（`planId`）/ `update_plan`、`delete_plan`（`projectId`+`planId`） | 删除仅草稿/已废弃 |
| 方案转任务 | `convert_plan_to_task` | `projectId`+`planId`（仅已采纳，不可重复转） |
| 从文件导入方案 | `import_plan_file` | `projectId`+`filePath`（txt/md/docx，≤5MB） |
| 建需求 | `create_requirement` / `create_requirements` | `projectId`+`name` / `items` |
| 需求状态流转 | `update_requirement_status` / `update_requirement_statuses` | `projectId`+`requirementId`+`status` |
| 查 / 改 / 删需求 | `get_requirement`（`requirementId`）/ `update_requirement`、`delete_requirement`（`projectId`+`requirementId`） | 仅待处理可改 |
| 需求挂方案 | `link_requirement_plans` / `unlink_requirement_plans` | `projectId`+`requirementId`+`planIds` |
| 统一评论（需求/方案通用） | `add_comment` / `add_comments`、`update_comment(s)`、`delete_comment(s)` | `projectId`+`targetType`+`targetId`+`content`，批量用 `items` |
| 看评论 | `list_comments` | `projectId`（可选 `targetType`+`targetId` 缩小范围） |

### 验证

| 意图 | 工具 | 必填参数 |
|---|---|---|
| 建验证卡 | `create_verification` / `create_verifications` | `projectId`+`name` / `items` |
| 卡内加验证项 | `add_verification_item` / `create_verification_items` | `projectId`+`verificationId`+`content` / `items` |
| 勾选 / 退回 | `toggle_verification_item` / `toggle_verification_items` | `projectId`+`id`（单条纯切换，无 done）/ `projectId`+`items[].done`（批量给目标态） |
| Agent 执行后回填证据 | `report_verification_result` | `projectId`+`items[].id`+`evidence`（**仅 kind=agent 项**，自动勾选） |
| 数据断言（查库） | `verify_assertion_items` | `projectId`+`ids`（仅 kind=assertion 项） |
| 验证分类字典 | `create_verification_category` / `rename_verification_category` / `delete_verification_category` / `list_verification_categories` | `projectId`+`name` / `projectId`+`id` |
| 清空某分类的验证项 | `clear_verification_group` | `projectId`+`verificationId`+`category`（空串=通用组） |

验证项分 `human`（人工勾选）与 `agent`（Agent 执行后回填证据），两类不能互相代劳：human 项调 `toggle_*`，agent 项调 `report_verification_result`。

### 临时任务（随手记，不挂项目）

| 意图 | 工具 | 必填参数 |
|---|---|---|
| 记一条 | `quick_task_add` / `create_quick_tasks` | `content` / `items` |
| 列出 | `quick_task_list` | 无（默认只返回未完成） |
| 完成 / 退回 / 改内容 | `quick_task_update` / `update_quick_tasks` | `id`+`action` 或 `content` |
| 转正式任务 | `quick_task_convert` | `id`+`projectId` |
| 归档 | `quick_task_archive` | 无必填；`id` / `ids` / `all=true` 三选一 |
| 删除 | `quick_task_delete` / `delete_quick_tasks` | `id` |

### 文件、成员、消息、审计、检索、版本

| 意图 | 工具 |
|---|---|
| 文件登记 / 列表 / 读内容 / 移动 / 删除 | `register_project_file`（`projectId`+`filePath`）、`list_project_files`、`get_project_file`、`read_project_file`（`projectId`+`fileId`）、`move_project_file`、`delete_project_file` |
| 文件夹 | `create_project_folder`、`update_project_folder`、`delete_project_folder` |
| 成员 | `list_members`、`create_member`、`update_member`、`delete_member` |
| 消息中心 | `list_messages`、`get_message_unread_count`、`mark_message_read`、`delete_message`、`get_message_config`、`update_message_config` |
| 审计日志 | `list_audit_logs` |
| 全文检索 | `search_all`（`keyword`；3 字以上走 FTS5） |
| 版本快照 | `list_versions`、`restore_version`、`set_version_label` |

`read_project_file` 只能读已登记的文件，不接受任意路径。

## 四、单条与批量

成对的接口里，**批量接口天然支持长度 1 的数组**，多条目一律用批量：

| 实体 | 单条 / 批量 |
|---|---|
| 任务 | `create_task` / `create_tasks`、`update_task` / `update_tasks`、`delete_task` / `delete_tasks` |
| 批注 | `create_annotation` / `create_annotations`、`update_annotation(s)`、`delete_annotation(s)` |
| 方案 | `create_plan` / `create_plans`、`update_plan(s)`、`delete_plan(s)` |
| 需求 | `create_requirement` / `create_requirements`、`update_requirement(s)`、`delete_requirement(s)` |
| 评论 | `add_comment` / `add_comments`、`update_comment(s)`、`delete_comment(s)` |
| 临时任务 | `create_quick_tasks` / `update_quick_tasks` / `delete_quick_tasks` |
| 验证卡 | `create_verification` / `create_verifications`、`delete_verification(s)` |
| 验证项 | `add_verification_item` / `create_verification_items`、`update_verification_item(s)`、`toggle_verification_item(s)`、`delete_verification_item(s)` |

失败语义不一样，决定你怎么分批：

- **批量新增 = 事务包裹**，任一条校验失败整体回滚，全成或全不成。
- **批量编辑 / 删除 / 流转 = 逐条独立**，单条失败不影响其他条，返回成功与失败清单及原因。

条目上限 50。超过就拆成多次调用。

## 五、会直接报错的硬约束

| 场景 | 约束 |
|---|---|
| 完成任务 | 该任务下**全部便利贴必须已确认**，否则拒绝；先 `confirm_annotations` |
| 退回任务 | 父任务仍为已完成时，子任务不能标记未完成 |
| 需求 | 仅「待处理」可改名称/简述/优先级/关联；已完成/已取消不可编辑，且已完成禁止删除 |
| 方案 | 仅草稿/已废弃可删；标题与内容仅草稿/进行中可改；已转任务且任务存在时状态受限 |
| 项目 | 含已完成任务时禁止删除；仅非进行中可归档 |
| 项目集 | 集下还有项目时禁止删除 |
| 删除 | 一律留审计；父任务删除会级联删子任务 |

## 六、常用组合

**接手一个项目先看全貌**

```
list_projects                     → 拿 projectId
get_project { id, view: "summary" } → 任务树轮廓
list_tasks { projectId }           → 任务明细
get_project_risks { projectId }    → 风险（只读）
ask_project { projectId, scope: "all" } → 一次性拿总结/决策/时间线
```

**建一条任务 + 说明性批注**

```
create_task { projectId, name, parentTaskId?, priority? }
create_annotation { projectId, taskId, content, kind: "note" }
```

**跑一轮 Agent 验证**

```
list_verification_items { projectId, verificationId }  → 找 kind=agent 的项
（执行 instruction 里的检查）
report_verification_result { projectId, items: [{ id, evidence: { runner, summary, detail } }] }
```
