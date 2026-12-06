# Repair Case: Harness CLI 版本标志冲突

## 现象

```
npx tsx src/cli/harness.ts verify --version v0.1.0
# 输出: 0.1.0
# verify 子命令根本没有执行
```

## 根因

commander 在 program 级别用 `--version` 注册了「打印版本并退出」。
即使子命令也声明了 `--version`，父级标志先被匹配，导致进程提前退出。

## 失败基线

存在，可用下述命令复现：

```bash
npx tsx src/cli/harness.ts verify --version v0.1.0 --project <any>
# 期望执行门禁，实际只打印 0.1.0 后退出
```

## 候选修复

把程序版本标志改为非冲突形式：

```ts
.version('0.1.0', '-V, --vers', 'output the harness version')
```

将 `--version` 留给子命令表示「合约版本」。

## 回归验证

修复后可正常进入执行分支，并输出：

```
🔍 Running quality gates for v0.1.0 in ...
```

并且负向用例（必失败门禁）返回退出码 1。

## 固化为规则

- 子命令的可选参数名不得与 commander 内置标志（`--version`/`--help`）冲突
- 对 CLI 行为的验收必须包含「命令确实执行」而非仅「进程未崩溃」