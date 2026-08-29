// Image-editing backend: image-in + edit instruction -> edited image out.
// Wired for the relay's gpt-image-2 `POST /v1/images/edits` (multipart form,
// JSON response with data[0].b64_json), but the shape is generic enough for
// any OpenAI-style image-edit endpoint.
//
// Node 18+ globals: FormData, Blob, fetch.

export async function editImage(edit, { buffer, mimeType, ext, instruction }, signal) {
  if (!edit.ready) throw new Error('图片编辑后端未配置（editBaseUrl/editApiKey/editModel）')
  const type = mimeType || 'image/png'
  const safeExt = ext || (type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png')
  // Image editing can take several minutes (relay allows up to 900s); cap own
  // timeout so unexpected hangs fail loudly instead of hanging the request.
  const effective = signal ?? AbortSignal.timeout(9 * 60 * 1000)

  const form = new FormData()
  form.append('prompt', instruction)
  form.append('model', edit.model)
  form.append('n', '1')
  form.append('quality', 'auto')
  form.append('response_format', 'b64_json')
  form.append('image', new Blob([buffer], { type }), `source.${safeExt}`)

  const response = await fetch(`${edit.baseUrl}/v1/images/edits`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${edit.apiKey}`, Accept: 'application/json' },
    body: form,
    signal: effective,
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`图片编辑接口错误 (HTTP ${response.status}): ${text.slice(0, 220)}`)
  }
  const json = await response.json()
  const first = Array.isArray(json?.data) ? json.data[0] : null
  const b64 = first?.b64_json || json?.b64_json || first?.url
  if (!b64 || typeof b64 !== 'string') {
    throw new Error('图片编辑接口未返回图像数据')
  }
  // A url in place of b64_json keeps the same contract; normalize to base64.
  if (b64.startsWith('data:') || /^https?:\/\//i.test(b64)) {
    const fetched = await fetch(b64, { signal })
    if (!fetched.ok) throw new Error(`下载编辑结果失败 (HTTP ${fetched.status})`)
    const buf = Buffer.from(await fetched.arrayBuffer())
    return {
      b64: buf.toString('base64'),
      mimeType: fetched.headers.get('content-type') || 'image/png',
      width: first?.width || 0,
      height: first?.height || 0,
    }
  }
  return { b64, mimeType: first?.mime_type || type, width: first?.width || 0, height: first?.height || 0 }
}