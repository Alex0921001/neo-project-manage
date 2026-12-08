## 更新内容

将 `neo-project-manage-v2` 的登记版本从 `v3.2.0` 更新到 `v3.3.2`。

| 项 | 值 |
| --- | --- |
| 版本 | v3.3.2 |
| tag | v3.3.2 |
| sha256 | `c3d58d9bfa98fbfd48c3bc6a0f826863edfd2c70e2f9d3a866ab3742abd634f9` |
| Release | https://github.com/Alex0921001/neo-project-manage/releases/tag/v3.3.2 |

## 本版变化

**修复 `create_task` 不可用**

平台调用 App 工具时会往入参注入 `context` 键。`create_task` 的未知参数拦截把它判成非法参数，直接抛「未知参数: context」，无论传什么合法参数都无法调用，只能改走批量接口。本版放行平台注入的键，schema 之外的业务参数仍照旧拦截（传 `done` 依然报错，不会静默忽略）。

**新增 Agent 工具索引**（`skills/neo-project-manage-tools`）

App 自带一份 125 个工具的参数索引，装好后随 App 被宿主注册。内容含工具名前缀溯源（宿主把名字压成「前 4 字符 + 12 位哈希」）、逐工具必填参数、ID 定位链路、8 对单条/批量接口的取舍、以及会直接报错的业务前置条件。索引准确性由仓库内审计脚本守，跑在 `npm test` 里。

## 变更范围

仅修改 `approvals.json` 单个文件中 `neo-project-manage-v2` 这一条：

- `tag`：`v3.2.0` → `v3.3.2`
- `sha256`：`9aaa81ff…b71679` → `c3d58d9b…d634f9`
- `readme`：Agent 段落补充工具索引一句

`registry.json` 未改动，仓库与发布者均未变更。共 3 行变更。

## 自测

| 项 | 结果 |
| --- | --- |
| 单元测试 | 150 项通过，0 失败 |
| 参数一致性审计 | 0 error，0 warning，125 个工具全覆盖 |
| 构建 | 通过，版本号注入正确 |
| 官方 packer | 通过，确定性 zip；warning 来自检查器自身的边界声明（`DYNAMIC_DEPENDENCIES_NOT_PROVEN`） |
| 实时验证 | `create_task` 传 `context` 不再报参数错；传 `done` 仍被拦截 |
| 数据兼容 | schema 未变更，旧数据直接沿用 |

## 权限

未变，仍为 5 项：`app/resources.read`、`app/tools.expose-to-model`、`app/process.spawn`、`app/ui.open-external`、`app/ui.clipboard-write`。本版未新增任何权限。

## 兼容

最低 Hana 版本 `1.1.0-beta`。本版不含破坏性变更，原有项目、任务、方案、需求数据全部沿用，无需迁移。
