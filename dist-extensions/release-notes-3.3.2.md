# v3.3.2

修复单条建任务工具不可用的问题，并为 Agent 补上 125 个工具的参数索引。

## 本版修复

**`create_task` 调用即报错**

平台调用 App 工具时会往入参里注入一个 `context` 键（会话与身份上下文）。`create_task` 的未知参数拦截把它判成非法参数，直接抛「未知参数: context」，导致这个工具无论传什么合法参数都无法调用，只能改走批量接口 `create_tasks`。

本版放行平台注入的键（`context`、`sessionId`、`agentId`、`messageId`、`toolCallId`），schema 之外的业务参数仍照旧拦截（比如给建任务传 `done`，仍然会报「未知参数: done」，不会静默忽略）。

## 本版新增

**Agent 工具索引**（`skills/neo-project-manage-tools`）

App 自带一份 125 个工具的参数索引，装好后随 App 一起被宿主注册，Agent 在项目管理场景里可以按意图直接定位工具，不用逐个试探。

内容覆盖：

| 内容 | 说明 |
| --- | --- |
| 工具名溯源 | 宿主把工具名压成「前 4 字符 + 12 位哈希」，索引给出 27 个前缀分别对应哪类动作 |
| 参数索引 | 一行一工具，必填字段逐项对齐 schema，含 `tasks[].name` 这类数组元素内的必填 |
| ID 定位链路 | 从项目集到验证卡的取 ID 顺序，避免猜 ID |
| 单条与批量 | 8 对单条/批量接口的对应关系，以及「新增整体回滚、编辑删除逐条独立」的失败语义差异 |
| 业务前置条件 | 完成任务前便利贴必须已确认、已完成需求不可删、方案仅草稿可删等硬约束 |

索引的准确性由仓库内的审计脚本守：`scripts/audit/skill-doc-consistency.mjs` 比对文档与 125 个工具的 schema，覆盖顶层必填、数组嵌套必填、枚举值域三层，跑在 `npm test` 里，文档与代码漂移会直接红灯。

## 自测

| 项 | 结果 |
| --- | --- |
| 单元测试 | 150 项通过，0 失败 |
| 参数一致性审计 | 0 error，0 warning，125 个工具全覆盖 |
| 构建 | 通过，官方 packer 打包，确定性 zip |
| 实时验证 | `create_task` 传 `context` 不再报参数错；传 `done` 仍被拦截 |
| 数据兼容 | schema 未变更，旧数据直接沿用 |

## 权限

未变，仍为 5 项：`app/resources.read`、`app/tools.expose-to-model`、`app/process.spawn`、`app/ui.open-external`、`app/ui.clipboard-write`。

## 兼容

最低 Hana 版本 `1.1.0-beta`。不含破坏性变更，无需迁移。

工具索引属 App 自带技能，宿主在会话建立时生成技能清单，已在运行的会话看不到新装的技能，新开会话即可。
