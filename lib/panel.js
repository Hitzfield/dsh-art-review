// Panel routes for the visual art-review panel.
//
// Routes (all same-origin fenced, JSON bodies):
//   GET  /art-review/status      -> { ok, ready, provider, model, eagleConfigured, eagleLibrary }
//   POST /art-review/analyze     -> { images:[{name,data(base64),width,height}], dimensions:[..], question? }
//                                  -> { critique, annotations: [...] } | { ok:false, error }
//   POST /art-review/save-eagle  -> { pngDataUrl, baseName, width, height }
//                                  -> { ok, path, id, name } | { ok:false, error }

import { analyzeAnnotated, generateEditInstruction } from './engine.js'
import { resolveProviderConfig, resolveEditConfig } from './config.js'
import { resolveEagleConfig, saveToEagle, sanitizeBaseName } from './eagle.js'
import { editImage } from './edit.js'

const MAX_IMAGES = 6
const MAX_BODY_BYTES = 40 * 1024 * 1024 // 40 MB
const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,([A-Za-z0-9+/=\s]+)$/i

export function originMatchesHost(req) {
  const host = req.headers.host
  if (typeof host !== 'string' || host === '') return true
  for (const value of [req.headers.origin, req.headers.referer]) {
    if (typeof value !== 'string' || value === '') continue
    let url
    try {
      url = new URL(value)
    } catch {
      return false
    }
    if (url.host !== host) return false
  }
  return true
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

function readBody(req, cap) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > cap) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(Buffer.concat(chunks).toString('utf8'))
      } catch (e) {
        reject(e)
      }
    })
    req.on('error', reject)
  })
}

function decodeImageDataUrl(dataUrl) {
  const match = IMAGE_DATA_URL_RE.exec(String(dataUrl || '').trim())
  if (!match) throw new Error('数据必须是 data:image/(png|jpeg|webp|gif|bmp);base64, 格式')
  const rawExt = match[1].toLowerCase()
  const ext = rawExt === 'jpg' ? 'jpg' : (rawExt === 'jpeg' ? 'jpg' : rawExt)
  const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
  if (buffer.length === 0) throw new Error('图片内容为空')
  return { buffer, mimeType, ext }
}

export function registerPanelRoutes(ctx, getConfig) {
  const disposeRoutes = []
  const register = (path, handler) => {
    const dispose = ctx.webServer.register({ kind: 'exact', path, handler })
    disposeRoutes.push(dispose)
  }

  register('/art-review/status', async (req, res) => {
    if (!originMatchesHost(req)) return json(res, 403, { ok: false, error: 'forbidden' })
    const config = resolveProviderConfig(getConfig())
    let eagle = { configured: false, library: '' }
    try {
      const resolved = resolveEagleConfig(getConfig())
      eagle = { configured: true, library: resolved.library, folderId: resolved.folderId }
    } catch (e) {
      eagle = { configured: false, library: '', error: e instanceof Error ? e.message : String(e) }
    }
    json(res, 200, { ok: true, ready: config.ready, provider: config.provider, model: config.model, eagle })
  })

  register('/art-review/analyze', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method not allowed' })
    if (!originMatchesHost(req)) return json(res, 403, { ok: false, error: 'forbidden' })
    let payload
    try {
      const raw = await readBody(req, MAX_BODY_BYTES)
      payload = JSON.parse(raw)
    } catch (e) {
      return json(res, 400, { ok: false, error: `无效请求: ${e instanceof Error ? e.message : String(e)}` })
    }
    const config = resolveProviderConfig(getConfig())
    if (!config.ready) {
      return json(res, 200, { ok: false, error: `视觉后端未配置: provider=${config.provider}, key ${config.apiKey ? 'set' : 'MISSING'}, model ${config.model || 'MISSING'}` })
    }
    const rawImages = Array.isArray(payload?.images) ? payload.images : []
    if (rawImages.length === 0) return json(res, 200, { ok: false, error: '没有图片' })
    if (rawImages.length > MAX_IMAGES) return json(res, 200, { ok: false, error: `一次最多 ${MAX_IMAGES} 张图` })
    // Per-image payload cap (base64 chars ≈ bytes × 1.34). The vision API
    // resets connections on oversized image payloads, so reject them loudly
    // instead of surfacing "fetch failed".
    const MAX_IMAGE_BASE64 = 8 * 1024 * 1024
    const images = []
    for (const img of rawImages) {
      const data = typeof img?.data === 'string' ? img.data.replace(/\s+/g, '') : ''
      if (!data) continue
      if (data.length > MAX_IMAGE_BASE64) {
        return json(res, 200, { ok: false, error: `图片 "${img?.name || '?'}" 过大（base64 ${(data.length / 1024 / 1024).toFixed(1)}MB，上限 8MB），请压缩后重试` })
      }
      const name = String(img?.name || `image-${images.length + 1}`)
      const ext = (name.split('.').pop() || 'png').toLowerCase()
      const mimeType = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
        : ext === 'webp' ? 'image/webp'
        : ext === 'gif' ? 'image/gif'
        : ext === 'bmp' ? 'image/bmp'
        : 'image/png'
      images.push({ mimeType, base64: data, width: Number(img?.width) || 0, height: Number(img?.height) || 0, name })
    }
    if (images.length === 0) return json(res, 200, { ok: false, error: '图片数据为空' })
    const dimensions = Array.isArray(payload?.dimensions) ? payload.dimensions.filter((d) => typeof d === 'string') : []
    const question = typeof payload?.question === 'string' ? payload.question : ''
    try {
      const result = await analyzeAnnotated(config, images, { dimensions, question }, req.signal)
      return json(res, 200, { ok: true, ...result })
    } catch (e) {
      const cause = e && e.cause && e.cause.code ? ` (${e.cause.code})` : ''
      return json(res, 200, { ok: false, error: `分析失败: ${e instanceof Error ? e.message : String(e)}${cause}` })
    }
  })

  // Generate an edited image (image-in → instruction → edited image out).
  register('/art-review/edit', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method not allowed' })
    if (!originMatchesHost(req)) return json(res, 403, { ok: false, error: 'forbidden' })
    let payload
    try {
      const raw = await readBody(req, MAX_BODY_BYTES)
      payload = JSON.parse(raw)
    } catch (e) {
      return json(res, 400, { ok: false, error: `无效请求: ${e instanceof Error ? e.message : String(e)}` })
    }
    const config = resolveProviderConfig(getConfig())
    const edit = resolveEditConfig(getConfig())
    if (!config.ready) return json(res, 200, { ok: false, error: `分析后端未配置: provider=${config.provider}, key ${config.apiKey ? 'set' : 'MISSING'}, model ${config.model || 'MISSING'}` })
    if (!edit.ready) return json(res, 200, { ok: false, error: '图片编辑后端未配置（config 需要 editBaseUrl / editApiKey / editModel）' })

    const img = payload?.image
    const data = typeof img?.data === 'string' ? img.data.replace(/\s+/g, '') : ''
    if (!data) return json(res, 200, { ok: false, error: '没有图片' })
    const name = String(img?.name || 'image')
    const ext = (name.split('.').pop() || 'png').toLowerCase()
    const mimeType = img?.mimeType
      || (ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png')
    const group = Array.isArray(payload?.dimensions) && payload.dimensions.length > 0 ? payload.dimensions[0] : (payload?.group || 'structure')
    const question = typeof payload?.question === 'string' ? payload.question : ''
    const buffer = Buffer.from(data, 'base64')

    // The edit pipeline (instruction + image edit) is slow and occasionally
    // fails transiently on the relay. Retry once with a short backoff.
    let instruction = ''
    let edited = null
    let lastError = null
    for (let attempt = 0; attempt < 2 && edited === null; attempt++) {
      try {
        // Step 1: derive a concise edit instruction from the analysis model.
        instruction = await generateEditInstruction(
          config,
          [{ mimeType, base64: data, name }],
          { group, question, styleFidelity: payload?.styleFidelity },
          req.signal,
        )
        // Step 2: run the image-editing model to produce the corrected image.
        edited = await editImage(edit, { buffer, mimeType, ext, instruction }, req.signal)
      } catch (e) {
        lastError = e
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1500))
      }
    }
    if (edited === null) {
      const cause = lastError && lastError.cause && lastError.cause.code ? ` (${lastError.cause.code})` : ''
      return json(res, 200, { ok: false, error: `改图失败: ${lastError instanceof Error ? lastError.message : String(lastError)}${cause}` })
    }
    return json(res, 200, { ok: true, instruction, image: edited })
  })

  register('/art-review/save-eagle', async (req, res) => {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method not allowed' })
    if (!originMatchesHost(req)) return json(res, 403, { ok: false, error: 'forbidden' })
    let payload
    try {
      const raw = await readBody(req, MAX_BODY_BYTES)
      payload = JSON.parse(raw)
    } catch (e) {
      return json(res, 400, { ok: false, error: `无效请求: ${e instanceof Error ? e.message : String(e)}` })
    }
    try {
      const eagle = resolveEagleConfig(getConfig())
      const { buffer, ext } = decodeImageDataUrl(payload?.pngDataUrl)
      const saved = saveToEagle(eagle, {
        buffer,
        ext,
        baseName: sanitizeBaseName(payload?.baseName || 'art-review'),
        width: payload?.width,
        height: payload?.height,
      })
      return json(res, 200, { ok: true, id: saved.id, name: saved.name, path: saved.path })
    } catch (e) {
      return json(res, 200, { ok: false, error: `保存失败: ${e instanceof Error ? e.message : String(e)}` })
    }
  })

  return () => { for (const d of disposeRoutes) d() }
}
