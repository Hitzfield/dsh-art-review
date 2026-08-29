// Structured annotation analysis for the art-review panel.
//
// The panel asks the vision model for a critique PLUS a list of visual
// annotations (normalized 0..1 coordinates) that the client renders on a
// canvas overlay of the original image: perspective correction lines, color
// region flags, eye-trace arrows, composition guides, etc.

export const DIMENSIONS = [
  { id: 'structure', label: '结构层：构图·透视·人体·视觉引导' },
  { id: 'light', label: '光色层：色彩·黑白灰·材质' },
  { id: 'lineart', label: '线稿' },
]

export const ANNOTATION_KINDS = ['line', 'arrow', 'rect', 'circle', 'ellipse', 'text', 'polygon']

// Three consolidated "改图层"(correction layers), each following a
// professional art-correction workflow. The model must DRAW the corrected
// result, not merely flag problems.
const DIMENSION_GUIDANCE = {
  structure: [
    '结构层改图示范（立意构成 → 透视结构 → 人体逻辑 → 视觉引导，按专业画师流程，稳住主次不要让线乱）：',
    '【立意构成】第一步先停笔画线，只判断：这幅画第一眼想让观众看什么、视线往哪走？若视觉中心不突出：用半透明深色覆盖压暗四周、在焦点画高对比圆圈；用箭头沿衣纹/光线/肢体朝向画引导线，把视线强行"拽"回主角面部或关键叙事点；用圆圈标出"视觉噪音"（抢戏的无关细节）；用多边形标出负空间（背景形状）并判断它与主体的节奏美感。',
    '【透视结构】忽略色彩，把画面当纯结构看：1) 用虚线画正确的视平线/地平线；2) 用圆点标出统一消失点（辅消点也标）；3) 用红色实线标当前错误的透视线方向、绿色实线画修正后方向，所有平行物体（屋檐、桌沿、地板缝、墙面）必须收敛于同一灭点体系；4) 人体部分：画出胸腔与盆腔的方块朝向（多边形/矩形块 + 扭转角度标注），判断体块在三维空间中的扭转是否一致——这是动态感的核心；5) 圈出"纸片感"位置（明暗交界线没有随球体/结构转折）。',
    '【人体逻辑】透过衣服看骨骼：1) 连接肩峰-大转子-脚踝的力线（线条）；2) 画绿色重心垂线，检查是否落在支撑脚范围内，不稳用红色标偏移；3) 用粗线画四肢骨架轴线（肩→肘→腕、髋→膝→踝），关节支点（肘/膝/锁骨窝）画小圆点；4) 用红色圈出肌肉拉伸/挤压应同步修改的地方（如抬臂时三角肌与胸肌的叠压）。',
    '【视觉引导】用箭头画出修正后的视线游走路径（主→次→焦点），标注如何用明暗压暗/提亮或引导线把视线拽回主角。',
    '目标：一图看懂这幅画的结构骨架该怎么立起来。',
  ].join('\n'),
  light: [
    '光色层改图示范（光色空气 → 明度 → 材质边缘，专业改图三步）：',
    '【光色空气】不看"颜色好不好看"，只看"光是否在逻辑中"：1) 先定光源方向（箭头标注）；2) 强制统一明度阶——亮部、灰部、暗部、闭塞阴影、反光，用明度条 + 区域标注；3) 用冷暖互补拉开空间（如亮部偏冷、暗部偏暖，反之亦然），用色块标注；4) 检查环境色反射是否融入固有色（如红布旁的白球必然带红灰），用色块示范；5) 圈出大气透视不一致处（近处饱和度高/对比强，远处饱和度低/对比弱）。',
    '【黑白灰】画一条正确的 0%~100% 明度条参照；用半透明深色/浅色覆盖标出应加深/提亮的区域并注明到百分之几；用箭头指出黑白灰层次应有的主次关系（焦点高对比、次要区低对比）。',
    '【材质与边缘】硬边抓眼、软边推空间：1) 按材质软硬标出硬边（骨骼凸起锋锐）与软边（脂肪肌肉柔过渡、远景模糊边）；2) 刻意让中心边缘软硬交替做丰富、边缘区做单调，用短线示意；3) 标出笔触疏密——密集笔触应在焦点、平涂留给次要区；4) 圈出"死硬边"（像剪纸）或"全虚边"（像没对焦）的问题。',
    '目标：一图看懂光色氛围与材质边缘该怎么改，并生成 colorRecipe 效果图。',
  ].join('\n'),
  lineart: [
    '线稿改图示范：1) 圈出缺少【闭锁阴影】的位置，并就地画出阴影示意（深色短线/闭合色块）；2) 用箭头标出需要加粗的轮廓线段与需要减细的细节线；3) 按材质给出硬边/软边建议；4) 用文字注明线压节奏问题与修正方向。',
  ].join('\n'),
}

export function buildAnnotationPrompt({ dimensions, question }) {
  const dims = Array.isArray(dimensions) && dimensions.length > 0
    ? dimensions.filter((d) => DIMENSION_GUIDANCE[d])
    : ['structure', 'light']
  const guidance = dims.map((d) => `- ${DIMENSION_GUIDANCE[d]}`).join('\n')
  const dimText = dims.map((d) => DIMENSIONS.find((x) => x.id === d)?.label ?? d).join('、')
  const extra = question && String(question).trim() ? `\n用户补充要求：${String(question).trim()}` : ''
  const colorRecipeLine = dims.includes('light')
    ? '- 【光色层必填】除了 annotations，还必须输出 "colorRecipe" 对象（用于把调色直接应用到原图、生成效果图）：{"brightness":0.9~1.25, "contrast":0.9~1.3, "saturation":0.8~1.6, "hue":-30~30, "temperature":-40~40（正值暖/负值冷）, "regions":[{"x,y,w,h"(0~1), "tint":"rgba(..)", "mode":"soft-light|multiply|darken|lighten", "opacity":0.15~0.7}]}。全局参数按画面实际需要给；regions 给出 1~5 个需要局部调色的区域（如暗部去死黑、亮部提纯、脏色换色）。只有画面本身是纯线稿/完全没有色彩信息时才可以省略 colorRecipe（并在 critique 中说明）。'
    : ''
  return [
    '你是一位拥有 20 年经验的资深数字绘画导师（Art Director），擅长日系赛璐璐、厚涂和伪厚涂。',
    '请分析这张绘画作品。你的任务不是只指出问题，而是要【像导师在原图直接改图】那样，把正确的结构/透视/明度/色彩/材质用参考线、结构线、色块、明度条画出来。',
    `本次改图层：${dimText}。`,
    '',
    '改图绘制指引：',
    guidance,
    '',
    '输出要求：',
    '- 只输出一个 JSON 对象，不要 markdown 代码块、不要任何其他文字。',
    '- 结构：{"critique": "中文结构化复盘文字（说明画了什么修正示范、为什么），精炼可执行", "annotations": [批注对象...], "colorRecipe": {...}}',
    colorRecipeLine ? colorRecipeLine : '',
    '- 批注对象 kind 只能是：line（线段）、arrow（折线箭头）、rect（矩形）、circle（圆）、ellipse（椭圆）、text（文字）、polygon（多边形）。',
    '- 所有坐标使用 0~1 归一化（x 向右、y 向下，相对图片宽高），数字保留 3 位小数。',
    '- 颜色用 #rrggbb；fill 用 rgba(r,g,b,a)。width 为线宽（1~6）。size 为字号（12~28）。label 用简短中文（不超过 14 字）。',
    '- line: {kind, x1,y1,x2,y2, color, width?, dashed?, label?}',
    '- arrow: {kind, points:[[x,y],...]（至少2点）, color, width?, label?}',
    '- rect: {kind, x,y,w,h, color, width?, fill?, label?}',
    '- circle: {kind, x,y,r, color, width?, fill?, label?}',
    '- ellipse: {kind, cx,cy,rx,ry, color, width?, fill?, label?}（用于画头部等椭圆结构）',
    '- text: {kind, x,y,text, color?, size?}',
    '- polygon: {kind, points:[[x,y],...]（至少3点）, color, fill?, label?}',
    '- 当选中【光色层】时，额外输出 colorRecipe（用于把调色直接应用到原图生成效果图）：{"brightness":0.9~1.25, "contrast":0.9~1.3, "saturation":0.8~1.6, "hue":-30~30, "temperature":-40~40（正值偏暖、负值偏冷）, "regions":[{"x,y,w,h"(0~1), "tint":"rgba(..)", "mode":"soft-light|multiply|darken|lighten", "opacity":0.15~0.7}]}。regions 为需要局部调色的区域（如暗部去死黑、亮部提纯、脏色区换色），1~5 个；全局参数按画面实际需要给，无需调整就省略该字段。',
    '- 修正示范要画得足够详细（8~20 个批注），但要挑最重要的、颜色按语义统一（红色=错误/需改，绿色=正确/修正后，蓝色=结构/参考），不要淹没原图、不要画得太乱。',
    extra,
  ].join('\n')
}

/**
 * Prompt the analysis VLM for a concise edit instruction (plain Chinese text,
 * no JSON) that a downstream image-editing model can execute to produce the
 * corrected image.
 */
export function buildEditInstructionPrompt({ group, question, styleFidelity }) {
  const g = DIMENSION_GUIDANCE[group] ? group : 'structure'
  const label = DIMENSIONS.find((x) => x.id === g)?.label || g
  const extra = question && String(question).trim() ? `。用户补充：${String(question).trim()}` : '。'
  const fidelity = Number.isFinite(Number(styleFidelity)) ? Math.min(100, Math.max(0, Number(styleFidelity))) : 80
  // 风格保真度：高=严格锁风格；中=以原风格为主、允许自然融合；低=允许 AI 自由优化画风
  let styleClause
  if (fidelity >= 80) {
    styleClause = '必须保持原图的人物外貌、姿势、构图、画风、笔触、色调与整体气质【完全一致】，只做本轮指定范围内的最小修改，不新增/删除元素、不改变角色外观。'
  } else if (fidelity >= 45) {
    styleClause = '尽量保持原图的人物外貌与构图，画风、笔触、色调以原图为主，仅在被修改处做自然的融合调整以过渡干净，不新增/删除元素、不改变角色身份。'
  } else {
    styleClause = '人物身份与构图保持不变即可，画风、笔触、色调允许 AI 以更高的完成度自由优化重建，可适当重绘让整体更统一好看。'
  }
  // Condensed, single-issue list per layer: shorter instructions are more
  // reliably executed and less likely to be rejected by the edit model.
  const focused = {
    structure: '只修正结构与透视：统一场景消失点、修正人物体块扭转与重心、理顺四肢轴线；画面内容与构图不动。',
    light: '只修正光色与材质：统一光源方向、拉开明度层次、暗部去死黑并融入环境色、按材质修边缘；画面内容与构图不动。',
    lineart: '只修正线稿：补闭锁阴影、调整线压粗细节奏与边缘软硬；画面内容与构图不动。',
  }[g] || DIMENSION_GUIDANCE[g]
  return [
    '你是一位资深绘画改图师。请针对这张画，为"图像编辑 AI"写一段中文改图指令，让它直接生成修改后的图。',
    `要求：① ${styleClause}② 只针对画里的实际问题做精确可执行的修改；③ 写成一段流畅中文，160 字以内，不要编号、不要解释原因、不要 JSON、不要任何其他文字，只输出那段改图指令本身。`,
    `本轮改图层：${label}。${focused}`,
    extra,
  ].join('\n')
}
export function extractAnnotationJson(text) {
  if (typeof text !== 'string') return null
  let t = text.trim()
  // strip markdown fences
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) t = fence[1].trim()
  // find the outermost balanced {...} block
  const start = t.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escape = false
  let end = -1
  for (let i = start; i < t.length; i++) {
    const ch = t[i]
    if (inString) {
      if (escape) escape = false
      else if (ch === '\\') escape = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; continue }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) { end = i; break }
    }
  }
  if (end === -1) return null
  const block = t.slice(start, end + 1)
  try {
    return JSON.parse(block)
  } catch {
    return null
  }
}

const CLAMP01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

function num(v, fallback = 0) {
  return Number.isFinite(Number(v)) ? Number(v) : fallback
}

function sanitizeColor(color, fallback = '#ff4d4f') {
  if (typeof color !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim())) return fallback
  return color.trim()
}

function sanitizeFill(fill) {
  if (typeof fill !== 'string' || !/^rgba?\([\d\s.,%]+\)$/.test(fill.trim())) return undefined
  return fill.trim()
}

/** Validate + normalize one annotation object. Returns null if unusable. */
function sanitizeAnnotation(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const kind = raw.kind
  if (!ANNOTATION_KINDS.includes(kind)) return null
  const out = { kind, color: sanitizeColor(raw.color), width: Math.min(6, Math.max(1, Math.round(num(raw.width, 2)))) }
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 12) : ''
  if (label) out.label = label
  if (raw.dashed === true) out.dashed = true
  const fill = sanitizeFill(raw.fill)
  if (fill) out.fill = fill
  if (kind === 'line') {
    out.x1 = CLAMP01(num(raw.x1)); out.y1 = CLAMP01(num(raw.y1))
    out.x2 = CLAMP01(num(raw.x2)); out.y2 = CLAMP01(num(raw.y2))
  } else if (kind === 'arrow') {
    const pts = Array.isArray(raw.points) ? raw.points.map((p) => Array.isArray(p) ? [CLAMP01(num(p[0])), CLAMP01(num(p[1]))] : null).filter(Boolean) : []
    if (pts.length < 2) return null
    out.points = pts
  } else if (kind === 'rect') {
    out.x = CLAMP01(num(raw.x)); out.y = CLAMP01(num(raw.y))
    out.w = Math.max(0.001, Math.min(1, num(raw.w, 0.1)))
    out.h = Math.max(0.001, Math.min(1, num(raw.h, 0.1)))
  } else if (kind === 'circle') {
    out.x = CLAMP01(num(raw.x)); out.y = CLAMP01(num(raw.y))
    out.r = Math.max(0.001, Math.min(1, num(raw.r, 0.05)))
  } else if (kind === 'ellipse') {
    out.cx = CLAMP01(num(raw.cx)); out.cy = CLAMP01(num(raw.cy))
    out.rx = Math.max(0.001, Math.min(1, num(raw.rx, 0.05)))
    out.ry = Math.max(0.001, Math.min(1, num(raw.ry, 0.05)))
  } else if (kind === 'text') {
    out.x = CLAMP01(num(raw.x)); out.y = CLAMP01(num(raw.y))
    out.text = typeof raw.text === 'string' ? raw.text.slice(0, 40) : ''
    if (!out.text) return null
    out.size = Math.min(28, Math.max(12, Math.round(num(raw.size, 16))))
    delete out.color
  } else if (kind === 'polygon') {
    const pts = Array.isArray(raw.points) ? raw.points.map((p) => Array.isArray(p) ? [CLAMP01(num(p[0])), CLAMP01(num(p[1]))] : null).filter(Boolean) : []
    if (pts.length < 3) return null
    out.points = pts
  }
  return out
}

/** Validate + normalize the colorRecipe object (used to render an effect image). */
function sanitizeColorRecipe(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  const out = {}
  const f = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : undefined)
  const b = f(raw.brightness, 0.5, 2)
  const c = f(raw.contrast, 0.5, 2)
  const s = f(raw.saturation, 0, 3)
  const h = f(raw.hue, -90, 90)
  const t = f(raw.temperature, -80, 80)
  if (b !== undefined) out.brightness = b
  if (c !== undefined) out.contrast = c
  if (s !== undefined) out.saturation = s
  if (h !== undefined) out.hue = h
  if (t !== undefined) out.temperature = t
  const regions = Array.isArray(raw.regions) ? raw.regions : []
  const REGION_MODES = ['soft-light', 'multiply', 'darken', 'lighten']
  const cleaned = regions.map((r) => {
    if (r === null || typeof r !== 'object') return null
    const tint = sanitizeFill(r.tint)
    if (!tint) return null
    const mode = REGION_MODES.includes(r.mode) ? r.mode : 'soft-light'
    return {
      x: CLAMP01(num(r.x)), y: CLAMP01(num(r.y)),
      w: Math.max(0.001, Math.min(1, num(r.w, 0.1))),
      h: Math.max(0.001, Math.min(1, num(r.h, 0.1))),
      tint, mode,
      opacity: Math.min(0.9, Math.max(0.05, num(r.opacity, 0.4))),
    }
  }).filter(Boolean).slice(0, 6)
  if (cleaned.length > 0) out.regions = cleaned
  return Object.keys(out).length > 0 ? out : undefined
}

/** Validate a whole parsed model result into { critique, annotations, colorRecipe }. */
export function normalizeAnnotationResult(parsed) {
  if (parsed === null) return { critique: '', annotations: [] }
  // Recover from double-encoded JSON: some responses put the whole JSON object
  // inside the critique string. Parse the inner object and use it instead.
  if (typeof parsed.critique === 'string' && /^\s*\{/.test(parsed.critique)) {
    const inner = extractAnnotationJson(parsed.critique)
    if (inner !== null) parsed = inner
  }
  const critique = typeof parsed.critique === 'string'
    ? parsed.critique
    : ''
  const list = Array.isArray(parsed?.annotations) ? parsed.annotations : []
  const annotations = list.map(sanitizeAnnotation).filter(Boolean).slice(0, 30)
  const colorRecipe = sanitizeColorRecipe(parsed?.colorRecipe)
  return colorRecipe ? { critique, annotations, colorRecipe } : { critique, annotations }
}

/** Simple deterministic id (not cryptographic). */
export function randomId(chars = 13) {
  const pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let out = ''
  for (let i = 0; i < chars; i++) out += pool[Math.floor(Math.random() * pool.length)]
  return out
}
