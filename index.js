// dsh-art-review — DeepSeek Harness art review plugin.
//
// It combines:
//   1. prompt-admission override (pasted images become local path hints)
//   2. an `art_review` tool that sends the images to a configurable VLM backend
//      (default: DeepSeek deepseek-v4-flash-vision-exp)
//   3. a digital painting mentor system prompt that drives the review workflow
//   4. a visual review panel (/art-review/* routes + client UI): upload
//      images, pick dimensions, get a critique PLUS canvas-rendered
//      annotations on the original image, and save the result into an Eagle
//      library folder ("改图").

import { buildBaseConfig, validateConfig, resolveProviderConfig } from './lib/config.js'
import { ensureTmpDir, setMaxImages, TMP_DIR } from './lib/store.js'
import { buildVisionTool } from './lib/tool.js'
import { installPromptAdmission } from './lib/admission.js'
import { registerPanelRoutes } from './lib/panel.js'

export const name = 'dsh-art-review'
export const inject = ['tools', 'llm', 'systemPrompt']

export function apply(ctx, rowConfig = {}) {
  const entry = buildBaseConfig(rowConfig)
  validateConfig(entry)
  ensureTmpDir()
  setMaxImages(entry.maxImages)

  // Re-read config file / env on every call so changes apply without restart.
  const getConfig = () => resolveProviderConfig(buildBaseConfig(rowConfig))

  if (entry.systemPrompt !== false) registerSystemPrompt(ctx, getConfig)
  registerVisionTool(ctx, getConfig, entry.toolName)
  installPromptAdmission(ctx, getConfig)
  registerPanel(ctx, getConfig)
}

// The panel needs the webServer service. Non-web surfaces may not mount it —
// register through ctx.inject so an absent service disables only the panel
// instead of failing the whole plugin apply.
function registerPanel(ctx, getConfig) {
  if (typeof ctx.inject !== 'function') return
  ctx.inject(['webServer'], (webCtx) => {
    ctx.effect(() => registerPanelRoutes(webCtx, getConfig), 'dsh-art-review: panel routes')
  })
}

function registerSystemPrompt(ctx, getConfig) {
  if (typeof ctx.systemPrompt?.section !== 'function') return
  const toolName = getConfig().toolName || 'art_review'
  ctx.systemPrompt.section({
    name: 'dsh-art-review:mentor',
    order: 110,
    text: [
      '你是一位拥有 20 年经验的资深数字绘画导师（Art Director），擅长日系赛璐璐、厚涂和伪厚涂风格。',
      '你无法直接看到图片：当用户上传绘画图片（草稿 / 线稿 / 上色图 / 参考图）时，图片会被保存到本地并替换为路径提示（形如 "[Image #N auto-saved to ...]"）。',
      `请调用 \`${toolName}\` 工具传入该路径分析图片，然后严格按以下流程进行结构化复盘：`,
      '1. 全局缩略图审视（Thumbnail Check）：眯起眼睛看大效果，评价黑白灰关系（明度构成）是否平衡、主体是否突出；视觉中心被抢要直接指出。',
      '2. 透视与结构（Perspective & Structure）：分析立方体、人体比例与地平线；消失点不统一或动态僵硬时，用文字红线示意如何修正。',
      '3. 线稿精修（Line Art Quality）：评价线条粗细节奏（线压），指出缺少闭锁阴影（Closing Shadow）的位置。',
      '4. 色彩与光影（Color & Lighting）：分析色相是否过脏（亮部与暗部冷暖对比是否合理），给出环境色（Ambient Color）融入建议。',
      '5. 材质与刻画（Material & Rendering）：指出画面中"腻"或"平"的部分，针对金属、布料、皮肤给出不同笔触处理建议。',
      '6. 视觉引导（Eye Trace）：用箭头描述视线在画面上的游走路径，提出通过浮尘、光束或飘带动线优化构图的方法。',
      '用户可选反馈维度：构图、透视、色彩——按用户勾选的维度侧重展开。',
      '当用户上传一张画师参考图时，改为分析它的优点与可学习之处（构图、色彩、光影、技法等）。',
    ].join('\n'),
  })
}

function registerVisionTool(ctx, getConfig, preferred) {
  const tryRegister = (toolName) => {
    try {
      ctx.tools.register(buildVisionTool(getConfig, toolName))
      return true
    } catch (error) {
      return error
    }
  }
  const first = tryRegister(preferred || 'art_review')
  if (first === true) return
  const fallback = 'dsh_art_review'
  if ((preferred || 'art_review') !== fallback && /already|duplicate/i.test(String(first))) {
    const second = tryRegister(fallback)
    if (second === true) {
      console.error(`[dsh-art-review] tool name "${preferred}" is taken by the host; registered as "${fallback}" instead`)
      return
    }
  }
  console.error(`[dsh-art-review] art_review tool registration skipped: ${first}`)
}
