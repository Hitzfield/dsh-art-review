// Structured annotation analysis for the art-review panel.
//
// The panel asks the vision model for a critique PLUS a list of visual
// annotations (normalized 0..1 coordinates) that the client renders on a
// canvas overlay of the original image: perspective correction lines, color
// region flags, eye-trace arrows, composition guides, etc.

export const DIMENSIONS = [
  { id: 'composition', label: '构图' },
  { id: 'perspective', label: '透视' },
  { id: 'figure', label: '人体框图' },
  { id: 'lineart', label: '线稿' },
  { id: 'value', label: '黑白灰/明度' },
  { id: 'color', label: '色彩光影' },
  { id: 'material', label: '材质刻画' },
  { id: 'eyetrace', label: '视觉引导' },
]

export const ANNOTATION_KINDS = ['line', 'arrow', 'rect', 'circle', 'ellipse', 'text', 'polygon']

// Per-dimension "correction demo" guidance: each dimension must DRAW the
// FIXED result (correct perspective for environment AND anatomy, correct
// value distribution, correct color samples), not merely flag the problem.
const DIMENSION_GUIDANCE = {
  composition: '构图修正示范：用虚线画出修正后的三分法/黄金分割参考线；用矩形标出主体应处的正确位置与视觉中心；用箭头指出当前构图失衡/留白的偏移方向；用圆圈标出应强化的焦点。',
  perspective: '透视修正示范（重点）：1) 用虚线画出正确的【地平线】；2) 用圆点标出正确的【消失点】；3) 环境部分：用红色实线标出当前错误的透视线方向，用绿色/蓝色实线画出【修正后的正确透视结构线】（墙面、地板、家具、背景建筑等的走向）；4) 人体部分：必须【先找准人体的空间位置】，再用绿色线画出正确的【人体透视线】（脚底与地面的接触点必须在正确的透视面上、双腿与躯干轴线朝向消失点、头部在正确的视平线高度），人体位置找错是最大问题，务必让骨架线与环境消失点体系一致；5) 用半透明多边形示意应修正的结构区域。目标：让人一眼看懂正确的透视该怎么画。',
  figure: '人体框图（重点）：用【火柴人/木偶式人体框图】画出人物的正确结构与姿态，这是最直白的形式：1) 先找准人体位置与比例：用椭圆画出头部（ellipse，标注头身比是否合适）；2) 胸腔与骨盆各画一个倾斜的多边形/矩形块（polygon/rect），标出扭动方向与角度；3) 四肢用粗线画骨架轴线（肩→肘→腕、髋→膝→踝），关节处画小圆点（circle）；4) 画绿色【重心垂线】（从颈窝垂直落到支撑脚），若重心不稳用红色线标出偏移；5) 若当前人体有透视/比例/姿态错误（腿长、肩宽、扭转僵硬），用红色圈出错误部位并用文字注明修正。目标：让人一眼看懂正确的人体骨架与姿态。',
  lineart: '线稿修正示范：1) 用圆圈/矩形标出缺少【闭锁阴影】的位置，并直接在相应位置画出阴影示意（深色短线/闭合色块）；2) 用箭头标出需要加粗的轮廓线段、需要减细的细节线；3) 用文字注明线压节奏问题与修正方向。',
  value: '黑白灰/明度修正示范（重点）：1) 在画面角落画一条【正确明度条】——从 0% 黑到 100% 白的一排灰阶色块（用 rect+fill 画，每个色块配 label 注明百分比）；2) 用半透明深色/浅色覆盖（rect+fill）标出当前明度错误区域：应加深处盖深灰、应提亮处盖浅灰/白，并注明修正方向（如"加深至 30%"）；3) 用箭头指出黑白灰层次应如何拉开/收拢；4) 若主体与背景明度没拉开，用圆圈标出焦点并说明正确明度差。',
  color: '色彩修正示范（重点）：1) 在问题区域旁画【正确色卡】——用 2~4 个 rect+fill 色块给出建议色相（暗部替换色、环境色、主色倾向），每个色块配 label（如"暗部用蓝紫"）；2) 用半透明色块覆盖当前脏色/死黑区域，示意替换成什么颜色；3) 用箭头标出冷暖过渡的正确方向；4) 标出哪些区域该融入环境色并画出色块示范。',
  material: '材质刻画示范：1) 用矩形标出画得"平/腻"的材质区域；2) 在区域内画出【笔触/纹理方向示范】（一组平行短线或示意纹理）；3) 金属/布料/皮肤分别给出不同刻画方向建议（用文字+短线）。',
  eyetrace: '视觉引导修正示范：1) 用带箭头的折线画出【修正后的视线游走路径】（主→次→焦点）；2) 用圆圈标出应加强的焦点位置；3) 用短线/小圆点示意可加的浮尘、光束、飘带等引导元素的最佳位置。',
}

export function buildAnnotationPrompt({ dimensions, question }) {
  const dims = Array.isArray(dimensions) && dimensions.length > 0
    ? dimensions.filter((d) => DIMENSION_GUIDANCE[d])
    : ['composition', 'perspective', 'value', 'color']
  const guidance = dims.map((d) => `- ${DIMENSION_GUIDANCE[d]}`).join('\n')
  const dimText = dims.map((d) => DIMENSIONS.find((x) => x.id === d)?.label ?? d).join('、')
  const extra = question && String(question).trim() ? `\n用户补充要求：${String(question).trim()}` : ''
  const colorRecipeLine = dims.includes('color')
    ? '- 【色彩光影维度必填】除了 annotations，还必须输出 "colorRecipe" 对象（用于把调色直接应用到原图、生成效果图）：{"brightness":0.9~1.25, "contrast":0.9~1.3, "saturation":0.8~1.6, "hue":-30~30, "temperature":-40~40（正值暖/负值冷）, "regions":[{"x,y,w,h"(0~1), "tint":"rgba(..)", "mode":"soft-light|multiply|darken|lighten", "opacity":0.15~0.7}]}。全局参数按画面实际需要给；regions 给出 1~5 个需要局部调色的区域（如暗部去死黑、亮部提纯、脏色换色）。只有画面本身是纯线稿/完全没有色彩信息时才可以省略 colorRecipe（并在 critique 中说明）。'
    : ''
  return [
    '你是一位拥有 20 年经验的资深数字绘画导师（Art Director），擅长日系赛璐璐、厚涂和伪厚涂。',
    '请分析这张绘画作品。你的任务不是只指出问题，而是要【画出修正后的示范】——像导师在原图上直接改图一样，把正确的透视/明度/色彩等用参考线、结构线、色块、明度条画出来。',
    `本次选中维度：${dimText}。`,
    '',
    '每个维度的修正示范绘制指引：',
    guidance,
    '',
    '输出要求：',
    '- 只输出一个 JSON 对象，不要 markdown 代码块、不要任何其他文字。',
    '- 结构：{"critique": "中文结构化复盘文字（按选中维度组织，说明画了什么修正示范、为什么），精炼可执行", "annotations": [批注对象...], "colorRecipe": {...}}',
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
    '- 当选中维度包含【色彩光影】时，额外输出 colorRecipe（用于把调色直接应用到原图生成效果图）：{"brightness":0.9~1.25, "contrast":0.9~1.3, "saturation":0.8~1.6, "hue":-30~30, "temperature":-40~40（正值偏暖、负值偏冷）, "regions":[{"x,y,w,h"(0~1), "tint":"rgba(..)", "mode":"soft-light|multiply|darken|lighten", "opacity":0.15~0.7}]}。regions 为需要局部调色的区域（如暗部去死黑、亮部提纯、脏色区换色），1~5 个；全局参数按画面实际需要给，无需调整就省略该字段。',
    '- 修正示范要画得足够详细（8~20 个批注），但要挑最重要的，不要淹没原图。',
    extra,
  ].join('\n')
}

/**
 * Extract a JSON object from a model text response, tolerating ```json fences
 * and stray prose around the object.
 */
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
