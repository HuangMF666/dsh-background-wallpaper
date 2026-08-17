# dsh-background-wallpaper

一个面向 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai) 的**动态 Cordis 插件**：给整个界面加上可自定义的背景壁纸，侧边栏自动提取图片主色调，做成半透明毛玻璃效果。

## 效果预览

![效果预览](./assets/preview.png)

> 上图是示例背景 [`assets/bg1.jpg`](./assets/bg1.jpg) 的渲染效果：背景虚化 + 侧边栏主色玻璃 + 主区半透明蒙层。

## 功能

- **工作区图片浏览**：直接列出当前工作区里的子目录和图片文件，点击图片即可加载为壁纸
- **本机上传**：也可用浏览器文件选择器上传本地图片
- **手动路径**：输入相对路径（相对工作区根目录）或绝对路径加载
- **自定义裁剪**：缩放 + 水平位置 + 垂直位置三个滑块，选择要露出的画面区域
- **虚化程度**：0–20px，0.5px 步进
- **主区蒙层透明度**：20%–90%，控制主区底色的透明度
- **侧边栏变色**：自动提取图片主色调，半透明毛玻璃效果，透明度 10%–90% 可调

## 安装 / 使用

这是一个动态 Cordis 插件（进程内、临时生效），通过 DSH 的 `cordis_define` + `cordis_run` 使用：

1. 用 [`host.js`](./host.js) 的内容作为 `code.host`，用 [`client.js`](./client.js) 的内容作为 `code.client`
2. 调用 `cordis_define`（`idPrefix` 建议 `bgwall`，名称/用途见 [`manifest.json`](./manifest.json)）
3. 用返回的 `pluginId` + `packageId` 调用 `cordis_run`

加载后在 **设置 → 背景壁纸** 中操作。

## 文件结构

```
.
├── host.js        # Host 半部分：文件读取 + 目录浏览的 RPC 处理器
├── client.js      # 浏览器半部分：壁纸渲染、主色提取、设置面板 UI
├── manifest.json  # cordis_define 的元数据（名称 / 用途 / idPrefix）
├── assets/
│   ├── bg1.jpg     # 示例背景图
│   └── preview.png # 效果预览图
└── README.md
```

## 实现说明

- 壁纸通过 `body::before` 固定层 + `filter: blur()` 渲染，`background-position` + `transform: scale` 实现裁剪
- 主区底色 token `--dsw-alias-bg-base`、侧边栏 token `--dsw-specific-sidebar-fill` 通过 `theme.overrideTokens` 覆盖（同时提供 light/dark 双值）
- 主色提取在浏览器端用 `Image` + `canvas` 做直方图统计
- 文件读取在 Host 端用 `fs` 服务完成，转成 base64 data URL 返回
- 背景图与全部参数持久化到**工作区文件** `.dsh-bgwall-state.json`（Host 端 `fs` 读写，随工作区走），插件加载时自动恢复，刷新页面或平台重启后背景不丢失
- 所有副作用都挂在插件 fiber 上，停止/更新时自动还原

## 注意事项

- 动态插件是临时的、进程内的：代码本体需通过 `cordis_define` 重新加载，但背景配置会持久化到工作区文件 `.dsh-bgwall-state.json`，刷新/重启后自动恢复
- 状态文件只记录当前背景（图片以 data URL 内嵌），删掉该文件即可清除持久化背景
- 主区蒙层透明度调得过低时，主区文字对比度会下降，注意平衡
