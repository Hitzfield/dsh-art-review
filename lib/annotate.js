// Structured annotation analysis for the art-review panel.
//
// The panel asks the vision model for a critique PLUS a list of visual
// annotations (normalized 0..1 coordinates) that the client renders on a
// canvas overlay of the original image: perspective correction lines, color
// region flags, eye-trace arrows, composition guides, etc.

export const DIMENSIONS = [
  { id: 'composition', label: '构图' },
  { id: 'perspective', label: '透视' },
  { id: 'lineart', label: '线稿' },
  { id: 'color', label: '色彩光影' },
  { id: 'material', label: '材质刻画' },
  { id: 'eyetrace', label: '视觉引导' },
]

export const ANNOTATION_KINDS = ['line', 'arrow', 'rect', 'circle', 'text', 'polygon']

const DIMENSION_GUIDANCE = {
  composition: '构图：用虚线画三分法/黄金分割参考线；用矩形标出主体与视觉中心；用箭头指出失衡/留白问题；用圆圈标焦点。',
  perspective: '透视：画地平线（虚线）；用圆点标出消失点；红色实线标出当前错误的透视方向，绿色实线标出修正后的方向；用多边形示意应修正的结构区域。',
  lineart: '线稿：用圆圈/矩形标出缺少闭锁阴影的位置；用箭头标出需要加粗/减细的线条段；用文字注明线压问题。',
  color: '色彩光影：用矩形/多边形标出暗部死黑、颜色过脏的区域；在问题区域旁边画色块（用 rect + fill）示意建议的环境色；用箭头标出冷暖过渡方向。',
  material: '材质刻画：用矩形标出画得"平/腻"的材质区域；用箭头标出笔触/质感刻画方向；用文字注明材质建议。',
  eyetrace: '视觉引导：用带箭头的折线画出视线游走路径；用圆圈标出应加强的焦点；用短线/小圆点示意可加的浮尘、光束等引导元素。',
}

export function buildAnnotationPrompt({ dimensions, question }) {
  const dims = Array.isArray(dimensions) && dimensions.length > 0
    ? dimensions.filter((d) => DIMENSION_GUIDANCE[d])
    : ['composition', 'perspective', 'color']
  const guidance = dims.map((d) => `- ${DIMENSION_GUIDANCE[d]}`).join('\n')
  const dimText = dims.map((d) => DIMENSIONS.find((x) => x.id === d)?.label ?? d).join('、')
  const extra = question && String(question).trim() ? `\n用户补充要求：${String(question).trim()}` : ''
  return [
    '你是一位拥有 20 年经验的资深数字绘画导师（Art Director），擅长日系赛璐璐、厚涂和伪厚涂。',
    '请分析这张绘画作品，按用户勾选的维度给出文字复盘，并输出【可视化批注】用于在原图上画线/箭头/框/色块/文字。',
    `本次选中维度：${dimText}。`,
    '',
    '批注绘制指引（只输出与本维度相关的批注，别乱标）：',
    guidance,
    '',
    '输出要求：',
    '- 只输出一个 JSON 对象，不要 markdown 代码块、不要任何其他文字。',
    '- 结构：{"critique": "中文结构化复盘文字（按选中维度组织，精炼、可执行）", "annotations": [批注对象...]}',
    '- 批注对象 kind 只能是：line（线段）、arrow（折线箭头）、rect（矩形）、circle（圆）、text（文字）、polygon（多边形）。',
    '- 所有坐标使用 0~1 归一化（x 向右、y 向下，相对图片宽高），数字保留 3 位小数。',
    '- 颜色用 #rrggbb；fill 用 rgba(r,g,b,a)。width 为线宽（1~6）。size 为字号（12~28）。label 用简短中文（不超过 12 字）。',
    '- line: {kind, x1,y1,x2,y2, color, width?, dashed?, label?}',
    '- arrow: {kind, points:[[x,y],...]（至少2点）, color, width?, label?}',
    '- rect: {kind, x,y,w,h, color, width?, fill?, label?}',
    '- circle: {kind, x,y,r, color, width?, fill?, label?}',
    '- text: {kind, x,y,text, color?, size?}',
    '- polygon: {kind, points:[[x,y],...]（至少3点）, color, fill?, label?}',
    '- 批注数量控制在 4~12 个，挑最重要的，不要淹没原图。',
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

/** Validate a whole parsed model result into { critique, annotations }. */
export function normalizeAnnotationResult(parsed) {
  const critique = parsed !== null && typeof parsed.critique === 'string'
    ? parsed.critique
    : ''
  const list = Array.isArray(parsed?.annotations) ? parsed.annotations : []
  const annotations = list.map(sanitizeAnnotation).filter(Boolean).slice(0, 30)
  return { critique, annotations }
}

/** Simple deterministic id (not cryptographic). */
export function randomId(chars = 13) {
  const pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let out = ''
  for (let i = 0; i < chars; i++) out += pool[Math.floor(Math.random() * pool.length)]
  return out
}
