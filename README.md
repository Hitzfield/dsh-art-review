# dsh-art-review

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）打造的**绘画分析插件**：把 DeepSeek 视觉模型接入绘画反馈流程，让纯文本模型也能对草稿、线稿、上色图进行导师级复盘。

## 功能

- **图片粘贴准入**：纯文本模型也能在聊天框粘贴 / 上传绘画图片，图片保存到本地并替换为路径提示。
- **`art_review` 工具**：调用 DeepSeek 视觉模型（`deepseek-v4-flash-vision-exp`）分析图片，返回中文分析。
- **绘画导师提示词**：内置 20 年经验的数字绘画导师角色，按六步流程结构化复盘（缩略图审视 → 透视结构 → 线稿精修 → 色彩光影 → 材质刻画 → 视觉引导），支持构图 / 透视 / 色彩维度侧重，以及画师参考图的优点分析。

## 安装

```bash
dsh plugin --profile web add /path/to/dsh-art-review
```

重启 `dsh web` 并刷新浏览器。

## 配置

默认使用 DeepSeek 视觉模型，API Key 从环境变量 `DEEPSEEK_API_KEY` 读取（或在 `~/.config/dsh-art-review/config.json` 配置）：

```json
{
  "provider": "openai",
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-v4-flash-vision-exp",
  "apiKeyEnv": "DEEPSEEK_API_KEY"
}
```

配置优先级（高到低）：profile patch 行配置 > `~/.config/dsh-art-review/config.json` > `ART_REVIEW_*` 环境变量 > 内置默认值（DeepSeek）。

## 使用

1. 把绘画图片（草稿 / 线稿 / 上色图）粘贴进聊天框。
2. 告诉导师你想复盘什么（或勾选维度：构图 / 透视 / 色彩）。
3. 模型自动调用 `art_review` 工具识图，按六步流程输出复盘。

## License

MIT
