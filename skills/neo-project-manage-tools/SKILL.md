---
name: neo-project-manage-tools
description: 项目管理 App（neo-project-manage）74 个工具的参数索引，调用任何项目/任务类工具前先查这里。给全每个工具的必填参数、批量接口的取舍、以及会直接报错的业务前置条件。触发场景：查项目进度、建任务或子任务、加便利贴批注、写方案或需求、发评论、跑验证卡与验证项、记临时任务、管成员、全文检索。
---

# 项目管理工具索引

> ⚠️ **本版调整（v3.6.x）**：① 单条增删改全部下线，只用批量工具（单次传 1 条就是单条用法）；② 审计查询、项目会话关联、项目文件与文件夹写操作、方案转任务、字典增删改、项目关联客户读写、`read_project_file`、`import_plan_files`、`verify_assertion_items`、版本管理已下线；③ `quick_task_archive` 改名 `archive_quick_tasks`。下文出现的单条工具名（如 `create_task`）已不再注册，一律改用对应批量版（`create_tasks`，参数换成 items / tasks 数组）。当前 74 个工具全量清单见 `docs/capabilities.md` 的「Agent 工具（74 个）」表。

App id `neo-project-manage-v2`，74 个工具（tools/ 下共 179 个，其中 105 个在 `tools-hidden.json` 中隐藏，不注册）。下面的表就是索引：**参数列只列必填字段**，标「无」的表示必填为空，`items[].content` 这种写法表示数组元素内的必填字段。

## 一、工具名被宿主截断成哈希

宿主把工具名压成「前 4 个字符 + 12 位哈希」，例如 `..._crea_f27b4a7cdd10` 就是 `crea` 前缀的某个批量新建工具。后缀哈希不携带语义，74 个工具落在 13 个前缀里：

| 前缀 | 数量 | 覆盖的动作 |
|---|---|---|
| `dele` | 16 | 全部删除 |
| `upda` | 15 | 全部更新、编辑、状态流转 |
| `crea` | 13 | 全部新建（批量） |
| `list` | 13 | 全部列表查询 |
| `get_` | 7 | 详情查询 |
| `add_` | 3 | 批量加评论 / 批量登记客户文件 |

其余 7 个前缀各只对应一个工具：`arch`(archive_quick_tasks)、`conf`(confirm_annotations)、`conv`(convert_quick_tasks)、`quic`(quick_task_list)、`rena`(rename_verification_categories)、`repo`(report_verification_result)、`sear`(search_all)。

用工具的三条纪律：

1. 先按上面的前缀缩小范围，再在本文件按工具名查参数，**不要靠后缀哈希猜**。
2. 表里查不到时，看会话工具表里工具自带的中文描述（74 个工具每个都有一句）；`tool_help` 不带参数能列出全部工具名但没有描述。`tool_search` 在部分环境不可用（`search_tokenizer_unavailable`），不要把它当唯一兜底。
3. `dele_` 底下 16 个工具长得一模一样，全靠参数区分：看到 `taskIds` 就是任务、`annotationIds` 就是批注、`planIds` 就是方案、`customerId`+`fileId` 就是客户文件。传错字段宿主会按 schema 报「xxx 不能为空」，代价是多一轮。

## 二、写操作之前先拿 ID

ID 不能猜，按这条链路走：

| 要什么 | 工具 | 必填 |
|---|---|---|
| 全部项目集 | `list_dict_items` | `categoryCode: "project_set"` |
| 项目列表 | `list_projects` | 无（可按 projectSetId / keyword / status 过滤） |
| 项目全貌 | `get_project` | `id`（`view=summary` 拿轻量视图，任务多时先用它） |
| 任务列表 | `list_tasks` | `projectId` |
| 单个任务 | `get_task` | `taskId`（全局查询，不用传 projectId） |
| 方案详情 | `get_plan` | `planId` |
| 需求详情 | `get_requirement` | `requirementId` |
| 验证卡 | `get_verification` | `id` |

`get_task`、`get_plan`、`get_requirement`、`get_verification`、`get_project` 都支持完整 ID 或唯一短前缀，**不需要**先确认所属项目。

## 三、字典（含项目集）

项目集已改为字典内置分类 `project_set`（分类 id 也是 `project_set`），增删改全走字典工具（均为批量，整批事务）：

| 工具 | 必填 |
|---|---|
| `list_dict_categories` | 无 |
| `list_dict_items` | `categoryId` 或 `categoryCode`（如 `project_set`） |
| `create_dict_categories` | `items`（`items[].name`）|
| `update_dict_categories` | `items`（`items[].id`）|
| `delete_dict_categories` | `ids`（内置分类不可删；分类下有明细时拒绝） |
| `create_dict_items` | `items`（`items[].name`、`items[].value`；categoryId 或 categoryCode）|
| `update_dict_items` | `items`（`items[].id`；可改 name / value / remark / enabled，同分类内名称与值唯一）|
| `delete_dict_items` | `ids`（project_set 明细下有项目时拒绝） |

## 四、项目

| 工具 | 必填 |
|---|---|
| `create_project` | `name`（项目名最多 20 个字符） |
| `get_project` | `id` |
| `update_project` | `id`（归档、收藏、状态、成员、时间、改名字都在这里；改名同样最多 20 个字符） |
| `delete_project` | `id`（含已完成任务时拒绝） |
| `create_note` | `projectId`+`content` |
| `update_note` | `projectId`+`noteId`+`content` |
| `delete_note` | `projectId`+`noteId` |
| `link_project_session` | `projectId`+`sessionId` |
| `list_project_sessions` | `projectId` |
| `unlink_project_session` | `projectId`+`sessionId` |

## 五、任务

| 工具 | 必填 |
|---|---|
| `list_tasks` | `projectId` |
| `get_task` | `taskId` |
| `create_task` | `projectId`+`name` |
| `create_tasks` | `projectId`+`tasks`（`tasks[].name`；≤50） |
| `update_task` | `projectId`+`id` |
| `update_tasks` | `projectId`+`tasks`（`tasks[].id`；≤50） |
| `delete_task` | `projectId`+`id`（父任务级联删子任务） |
| `delete_tasks` | `projectId`+`taskIds` |

## 六、批注（便利贴）

| 工具 | 必填 |
|---|---|
| `list_annotations` | 无（用 `taskId` 或 `projectId` 缩小范围） |
| `create_annotation` | `projectId`+`taskId`+`content` |
| `create_annotations` | `projectId`+`taskId`+`items`（`items[].content`；≤50） |
| `update_annotation` | `taskId`+`annotationId`（**没有 projectId**） |
| `update_annotations` | `projectId`+`annotations`（`annotations[].id`） |
| `confirm_annotations` | `projectId`（再用 `ids` 或 `taskId` 缩小范围） |
| `delete_annotation` | `projectId`+`taskId`+`annotationId` |
| `delete_annotations` | `projectId`+`taskId`+`ids` |

## 七、方案

| 工具 | 必填 |
|---|---|
| `list_plans` | `projectId`（可选 `sort`：default/time/name，无 priority） |
| `get_plan` | `planId` |
| `create_plan` | `projectId`+`title` |
| `create_plans` | `projectId`+`items`（`items[].title`；≤50，事务整体回滚） |
| `update_plan` | `projectId`+`planId` |
| `update_plans` | `projectId`+`items`（`items[].id`） |
| `delete_plan` | `projectId`+`planId`（仅草稿/已废弃） |
| `delete_plans` | `projectId`+`planIds` |
| `convert_plan_to_task` | `projectId`+`planId`（仅已采纳，不能重复转） |
| `import_plan_file` | `projectId`+`filePath`（txt/md/docx，≤5MB） |
| `add_plan_comment` | `projectId`+`planId`+`content` |
| `update_plan_comment` | `projectId`+`commentId`+`content` |
| `delete_plan_comment` | `projectId`+`planId`+`commentId` |

## 八、需求

| 工具 | 必填 |
|---|---|
| `list_requirements` | `projectId`（可选 `sort`：default/time/name/priority） |
| `get_requirement` | `requirementId` |
| `create_requirement` | `projectId`+`name` |
| `create_requirements` | `projectId`+`items`（`items[].name`；≤50） |
| `update_requirement` | `projectId`+`requirementId`（仅待处理可改） |
| `update_requirements` | `projectId`+`items`（`items[].id`） |
| `update_requirement_status` | `projectId`+`requirementId`+`status`（待处理/已完成/已取消） |
| `update_requirement_statuses` | `projectId`+`items`（`items[].id`、`items[].status` 待处理/已完成/已取消） |
| `delete_requirement` | `projectId`+`requirementId`（已完成禁止删） |
| `delete_requirements` | `projectId`+`requirementIds` |
| `link_requirement_plans` | `projectId`+`requirementId`+`planIds` |
| `unlink_requirement_plans` | `projectId`+`requirementId`+`planIds` |

## 九、统一评论（需求 / 方案共用）

`targetType` 取 `requirement` 或 `plan`，`targetId` 是对应实体 ID。

| 工具 | 必填 |
|---|---|
| `list_comments` | `projectId`（可选 `targetType`+`targetId` 缩小范围） |
| `add_comment` | `projectId`+`targetType`（plan/requirement）+`targetId`+`content` |
| `add_comments` | `projectId`+`targetType`（plan/requirement）+`targetId`+`items`（`items[].content`） |
| `update_comment` | `projectId`+`commentId`+`content` |
| `update_comments` | `projectId`+`items`（`items[].id`、`items[].content`） |
| `delete_comment` | `projectId`+`commentId` |
| `delete_comments` | `projectId`+`commentIds` |

## 十、验证

验证项分 `human`（人工勾选）与 `agent`（Agent 执行后回填证据），两类不能互相代劳：human 项走 `toggle_*`，agent 项走 `report_verification_result`。

| 工具 | 必填 |
|---|---|
| `list_verifications` | `projectId` |
| `get_verification` | `id` |
| `create_verification` | `projectId`+`name` |
| `create_verifications` | `projectId`+`items`（`items[].name`；≤50） |
| `update_verification` | `projectId`+`id` |
| `delete_verification` | `projectId`+`id` |
| `delete_verifications` | `projectId`+`verificationIds` |
| `list_verification_items` | `projectId`+`verificationId` |
| `add_verification_item` | `projectId`+`verificationId`+`content` |
| `create_verification_items` | `projectId`+`verificationId`+`items`（`items[].content`；整份清单一次导入） |
| `update_verification_item` | `projectId`+`id` |
| `update_verification_items` | `projectId`+`items`（`items[].id`） |
| `toggle_verification_item` | `projectId`+`id`（单条是纯切换，没有 done 参数） |
| `toggle_verification_items` | `projectId`+`items`（`items[].id`、`items[].done` 给目标态，幂等） |
| `delete_verification_item` | `projectId`+`id` |
| `delete_verification_items` | `projectId`+`ids` |
| `report_verification_result` | `projectId`+`items`（`items[].id`、`items[].evidence`；仅 kind=agent 项，自动勾选） |
| `verify_assertion_items` | `projectId`+`ids`（仅 kind=assertion 项，查库断言） |
| `list_verification_categories` | `projectId` |
| `create_verification_category` | `projectId`+`name` |
| `rename_verification_category` | `projectId`+`id`+`name` |
| `delete_verification_category` | `projectId`+`id`（分类下的验证项归入「通用」） |
| `clear_verification_group` | `projectId`+`verificationId`（再用 `category` 指定组，空串=通用组） |

## 十一、临时任务（随手记，不挂项目）

| 工具 | 必填 |
|---|---|
| `quick_task_list` | 无（默认只返回未完成） |
| `quick_task_add` | `content` |
| `create_quick_tasks` | `items`（`items[].content`；≤50） |
| `quick_task_update` | `id`（`action` 取 complete/reopen） |
| `update_quick_tasks` | `items`（`items[].id`） |
| `quick_task_convert` | `id`+`projectId`（转正式任务） |
| `archive_quick_tasks` | 无必填键，但 `id` / `ids` / `all=true` 必须给一个 |
| `quick_task_delete` | 无必填键，但 `id` / `archivedAll` 必须给一个 |
| `delete_quick_tasks` | `ids` |

## 十二、文件与文件夹

| 工具 | 必填 |
|---|---|
| `register_project_file` | `projectId`+`filePath` |
| `list_project_files` | `projectId` |
| `get_project_file` | `projectId`+`fileId` |
| `read_project_file` | `projectId`+`fileId`（仅限已登记文件） |
| `move_project_file` | `projectId`+`fileId` |
| `delete_project_file` | `projectId`+`fileId` |
| `create_project_folder` | `projectId`+`name` |
| `update_project_folder` | `projectId`+`folderId` |
| `delete_project_folder` | `projectId`+`folderId`（递归删子目录） |

## 十三、客户管理

客户与项目是**多对多**关系，一个项目可挂多个客户。客户删除受保护：**被项目引用时禁止删除（归档项目也算引用）**，需要先 `set_project_customers` 解除关联或删除项目。

### 客户主体

| 工具 | 必填 |
|---|---|
| `list_customers` | 无（可选 `keyword` 模糊匹配名称/英文名/行业；返回含文件数、备注数、项目数） |
| `get_customer` | `customerId` |
| `create_customer` | `name`（唯一，≤50 字） |
| `update_customer` | `customerId`（未传的字段保持原值） |
| `delete_customer` | `customerId`（被项目引用时拒绝） |

### 客户文件（只登记路径，不动磁盘）

| 工具 | 必填 |
|---|---|
| `list_customer_files` | `customerId`（可选 `ext` / `name`） |
| `add_customer_file` | `customerId`+`path` |
| `add_customer_files` | `customerId`+`items`（`items[].path`；≤50，事务整体回弹） |
| `delete_customer_file` | `customerId`+`fileId` |

### 客户备注

备注为富文本（Tiptap HTML，可带 base64 图片），也兼容纯文本；入库前白名单清洗，换行与空格不丢。

| 工具 | 必填 |
|---|---|
| `list_customer_notes` | `customerId` |
| `create_customer_note` | `customerId`+`content` |
| `update_customer_note` | `customerId`+`noteId`+`content` |
| `delete_customer_note` | `customerId`+`noteId` |

### 客户 ↔ 项目关联

| 工具 | 必填 |
|---|---|
| `list_customer_projects` | `customerId`（按开始时间倒序，无日期排最后） |
| `get_project_customers` | `projectId` |
| `set_project_customers` | `projectId`+`customerIds`（**全量覆盖**语义；空数组=清空） |

`create_project` 与 `update_project` 也接受可选 `customerIds` 数组，建/改项目时一步带上客户；`update_project` 不传则不改动已有关系。

## 十四、成员、审计、检索、版本

| 工具 | 必填 |
|---|---|
| `list_members` | 无 |
| `create_member` | `name` |
| `update_member` | `id`+`name` |
| `delete_member` | `id`（只删名录，历史引用保留） |
| `list_audit_logs` | `projectId` |
| `search_all` | `keyword`（3 字以上走 FTS5） |
| `list_versions` | `projectId`+`targetType`（plan/requirement）+`targetId` |
| `restore_version` | `projectId`+`targetType`（plan/requirement）+`targetId`+`versionId` |
| `set_version_label` | `projectId`+`versionId` |

## 十五、批量工具（单条已下线）

单条增删改已全部下线，只用批量（**单次传 1 条就是单条用法**）：

| 实体 | 批量 |
|---|---|
| 项目 | `create_projects` `update_projects` `delete_projects` |
| 任务 | `create_tasks` `update_tasks` `delete_tasks` |
| 批注 | `create_annotations` `update_annotations` `delete_annotations` |
| 方案 | `create_plans` `update_plans` `delete_plans` `add_plan_comments` `update_plan_comments` `delete_plan_comments` `import_plan_files` |
| 需求 | `create_requirements` `update_requirements` `delete_requirements` `update_requirement_statuses` |
| 评论 | `add_comments` `update_comments` `delete_comments` |
| 验证卡 | `create_verifications` `update_verifications` `delete_verifications` |
| 验证项 | `create_verification_items` `update_verification_items` `toggle_verification_items` `delete_verification_items` |
| 验证分类 | `create_verification_categories` `rename_verification_categories` `delete_verification_categories` |
| 客户 | `create_customers` `update_customers` `delete_customers` |
| 客户备注 | `create_customer_notes` `update_customer_notes` `delete_customer_notes` |
| 客户文件 | `add_customer_files` `delete_customer_files` |
| 备注 | `create_notes` `update_notes` `delete_notes` |
| 成员 | `create_members` `update_members` `delete_members` |
| 临时任务 | `create_quick_tasks` `update_quick_tasks` `delete_quick_tasks` `convert_quick_tasks` |
| 版本 | `restore_versions` `set_version_labels` |

> 本版已再删：项目文件与文件夹写操作（`register_project_files` 等 6 个）、`convert_plans_to_tasks`、字典的 6 个增删改（字典只留 `list_dict_categories` / `list_dict_items`）。

失败语义不一样，决定怎么分批：

- 原有的批量新增（任务/批注/方案/需求/验证/临时任务/字典）**事务包裹**，任一条校验失败整体回滚，全成或全不成。
- 新增的批量（项目/文件夹/文件/备注/成员/客户/验证分类/版本/评论类）**逐条独立**：单条失败不影响其他条，返回成功与失败清单。
- 批量编辑 / 删除 / 流转 = 逐条独立。

条目上限 50，超过拆成多次调用。

## 十六、会直接报错的硬约束

| 场景 | 约束 |
|---|---|
| 完成任务 | 该任务下**全部便利贴必须已确认**，否则拒绝；先 `confirm_annotations` |
| 退回任务 | 父任务仍为已完成时，子任务不能标记未完成 |
| 需求 | 仅「待处理」可改名称/简述/优先级/关联；已完成禁止删除 |
| 方案 | 仅草稿/已废弃可删；标题与内容仅草稿/进行中可改；已转任务后状态受限 |
| 项目 | 含已完成任务时禁止删除；仅非进行中可归档 |
| 项目集 | 集下还有项目时禁止删除 |
| 客户 | 被项目引用时禁止删除（归档也算引用）；客户名称不可重名 |
| 删除 | 一律留审计；父任务删除级联删子任务 |

## 十七、常用组合

**接手一个项目先看全貌**

```
list_projects                        → 拿 projectId
get_project { id, view: "summary" }  → 任务树轮廓
list_tasks { projectId }             → 任务明细
```

**建一条任务 + 说明性批注**

```
create_tasks { projectId, tasks: [{ name, parentTaskId?, priority? }] }
create_annotations { projectId, taskId, items: [{ content, kind: "note" }] }
```

**跑一轮 Agent 验证**

```
list_verification_items { projectId, verificationId }  → 找 kind=agent 的项
（执行 instruction 里的检查）
report_verification_result { projectId, items: [{ id, evidence: { runner, summary, detail } }] }
```
