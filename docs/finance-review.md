# RHP Finance 本地检阅说明

本次改动仅在本地。未 push、未部署、未修改线上 Strapi schema 或真实财务数据。

## 查看页面

```powershell
npm run dev -- --host 127.0.0.1 --port 3001
```

- `http://127.0.0.1:3001/admin/finance-review`：独立检阅页，只有虚构的 Site 21 与 Site 99，不调用线上会员 API。
- `http://127.0.0.1:3001/admin`：原管理后台 → **RHP Memberships → Annual & Permanent · Finance**。这里使用现有会员资料，本地开发默认仍把财务操作保存到浏览器测试账本。
- 原有会员详情、Guest 列表、其他后台区块保持原有操作方式。它们原本就会连接线上 API；测试财务请优先使用独立检阅页。
- 检阅数据保存在当前浏览器 / origin 的 localStorage，刷新仍保留，换浏览器或端口不会自动共享。不会自动迁移到正式账本。
- 生产构建不会启用演示路由，也不会以 localStorage 代替正式数据库。

## 账本规则

| 期间 | 范围 | 标准应收 |
| --- | --- | --- |
| A | 截至 10/10/2024（含当天） | 未知，依据原业主资料逐笔录入 |
| B | 11/10/2024–10/10/2026 | 2 × A$1,936 = A$3,872 |
| C | 11/10/2026–10/10/2027 | A$1,936，11/10/2026 提前到期应收 |

1. 选择住户，**Open account** 确认三个完整年度的费用后，生成三笔标准 Charge，共 A$5,808；不会自动生成付款或 A 期历史债务。若有住户减免，可用有依据的 Credit 冲销对应收费。
2. Charge：交易日、收费期间、服务起止日、到期日、金额、描述及收费依据。
3. Payment：实际收款日、归属期间、金额、付款人、方式、银行或收据参考号、依据。收款日不决定 A/B/C 归属；跨期付款分开录入并保留相同银行参考号。
4. 每笔金额使用整数分。余额 = Charge − Payment − Credit + Refund。补录早期交易时，按交易日期重新排列并重算 running balance。
5. 不修改或删除原始流水。Credit 关联原 Charge；Refund 关联原 Payment。累计冲销不可超过原金额。录错付款时先冲销，再重新录入正确记录。
6. 未核实的旧业主资料可以先录入并标示 Unverified，之后通过 Verify record 附加核实依据，不覆盖原记录。
7. A 未完全核对前，总余额明确标记为 provisional。Review account 可以在有证据时标记历史已全部核对，包括确认历史无欠款；在这之前不会将未知金额当作完整的零欠款。
8. 自动状态：历史未完成 / 存在未核实记录为 Review；核对完整且有逾期费用为 Overdue；完整且各期间均无欠款为 Current。可人工记录 Disputed、Arrangement 或 Review，并写明原因和下一次付款日。清除人工覆盖请选择 Automatic。
9. ID 按 SiteNumber 显示，例如 RHP-021-A。数据库关联使用会员 documentId；同一 Site 多位会员分别记账，界面提示重复 Site，避免把新旧住户或共同住户静默合并。
10. 支持 CSV statement 与浏览器 Print / Save as PDF。CSV 包含完整交易、依据、创建人员和时间及审核日志。只导出当前住户。

## 后端代码（待检阅后安装）

财务接口、会员设置、银行导入和许可模板统一由 DreamOverseas/strapi-media360 管理。网站只发布静态文件。服务端发布须单独授权。

src/generated 仅保存已审核的浏览器模块与模板，请勿直接编辑。使用有权读取两个仓库的 GitHub CLI 账号，在网站根目录运行以下命令同步已通过测试的 Strapi main 版本。检查差异并提交前端变更。

```sh
npm run sync:browser
npm test
npm run build
```
