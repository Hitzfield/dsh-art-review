// Prompt-admission override: pasted images are accepted for text-only
// models, saved to a local store, and replaced with a path hint before the
// host's modality gate can reject the turn.
//
// Hardening (2026-08-22):
// - The override monkey-patches host-internal methods (`apiProxy.sessions`).
//   Patching is now guarded: only own, writable data properties are
//   reassigned, so a host shape change (getter-only / frozen / prototype
//   methods) degrades to a warning instead of throwing during apply — a
//   throw there used to fail the whole plugin apply and take the profile
//   (and with it the web UI) down.
// - Service lookups (`agents`, `agentDefaultModel`, `llm`) are guarded: a
//   missing service simply disables the affected path instead of throwing
//   inside `ctx.effect`.
// - Error envelopes now carry the `details` field the host's RPC error
//   shape always includes.
// - An install-once marker plus identity-checked restore prevent double
//   wrapping / stale restores when the plugin re-applies on hot reload.

import { saveImage, MEDIA_EXT } from './store.js'

// Own-symbol marker on apiProxy.sessions proving an earlier apply of this
// plugin already patched it; re-applies (HMR) must not nest another wrapper.
const PATCHED = Symbol.for('dsh-art-review.admission-patched')

export function installPromptAdmission(ctx, getConfig) {
  if (typeof ctx.inject !== 'function') return
  ctx.inject(['apiProxy'], (apiCtx) => {
    ctx.effect(() => installPromptAdmissionOverride(apiCtx, getConfig))
  })
}

// `ctx.get` throws for services that are not registered in the host. The
// override treats every service as optional, so acquire them defensively.
function safeGet(ctx, name) {
  try {
    return ctx.get(name)
  } catch {
    return undefined
  }
}

// Only patch a method that is an own, writable data property. Assigning to a
// getter-only, non-writable, or prototype-provided method throws a TypeError
// in strict mode (ES modules) — and that throw would fail the whole plugin
// apply, taking the profile down at boot.
function patchable(target, key) {
  if (target === null || typeof target !== 'object') return false
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  return descriptor !== undefined && typeof descriptor.value === 'function' && descriptor.writable === true
}

function installPromptAdmissionOverride(ctx, getConfig) {
  const sessions = safeGet(ctx, 'apiProxy')?.sessions
  if (sessions === undefined || typeof sessions.prompt !== 'function') return () => {}
  if (sessions[PATCHED]) return () => {} // a previous apply already patched; do not nest

  const agents = safeGet(ctx, 'agents')
  const agentDefaultModel = safeGet(ctx, 'agentDefaultModel')
  const pickedBySession = new Map()
  // Keep the exact original references for restoration (the host method must
  // be restored bit-for-bit, not a bound copy), and bound copies for calling
  // so `this` stays the sessions object when we invoke them.
  const originalPromptRef = sessions.prompt
  const originalPrompt = sessions.prompt.bind(sessions)
  const hasSelectModel = typeof sessions.selectModel === 'function'
  const originalSelectModelRef = hasSelectModel ? sessions.selectModel : undefined
  const originalSelectModel = hasSelectModel ? sessions.selectModel.bind(sessions) : undefined

  if (hasSelectModel && !patchable(sessions, 'selectModel')) {
    console.warn('[dsh-art-review] apiProxy.sessions.selectModel is not patchable; model-selection tracking disabled')
  }
  if (!patchable(sessions, 'prompt')) {
    console.warn('[dsh-art-review] apiProxy.sessions.prompt is not patchable; prompt-admission override disabled')
    return () => {}
  }

  let selectModelWrapper
  if (hasSelectModel && patchable(sessions, 'selectModel')) {
    selectModelWrapper = async (request) => {
      const result = await originalSelectModel(request)
      if (result?.result?.ok === true) {
        const payload = request?.payload
        if (payload?.provider !== undefined && payload?.model !== undefined && payload?.sessionId !== undefined) {
          pickedBySession.set(payload.sessionId, { provider: payload.provider, model: payload.model })
        }
      }
      return result
    }
    sessions.selectModel = selectModelWrapper
  }

  const promptWrapper = async (request) => {
    try {
      const payload = request?.payload
      const content = payload?.content
      if (!Array.isArray(content)) return originalPrompt(request)
      const imageParts = content.filter((part) => part?.type === 'image')
      if (imageParts.length === 0) return originalPrompt(request)

      const route = currentModelOf(agents?.get(payload.sessionId), agentDefaultModel, pickedBySession.get(payload.sessionId))
      const llm = safeGet(ctx, 'llm')
      if (route === undefined || llm === undefined) return originalPrompt(request)
      let imageCapable = false
      try {
        const info = await llm.resolveModelInfo(route.provider, route.model)
        imageCapable = info?.inputModalities !== undefined && info.inputModalities.includes('image')
      } catch {
        imageCapable = false
      }
      if (imageCapable) return originalPrompt(request)

      const toolName = getConfig().toolName || 'art_review'
      const replaced = content.map((part) => {
        if (part?.type !== 'image') return part
        const stored = savePastedImage(part)
        if (stored.ok) {
          return {
            type: 'text',
            text: `${stored.hint}\nThe active model is text-only and cannot view this image directly. Call the \`${toolName}\` tool with the path above to get a description.`,
          }
        }
        return {
          type: 'text',
          text: `[A pasted image could not be read by dsh-art-review: ${stored.error}. Tell the user.]`,
        }
      })
      return originalPrompt({ ...request, payload: { ...payload, content: replaced } })
    } catch (error) {
      return {
        rpcId: request?.rpcId,
        result: {
          ok: false,
          error: {
            code: 'attachment-error',
            message: error instanceof Error ? error.message : String(error),
            details: {},
          },
        },
      }
    }
  }
  sessions.prompt = promptWrapper
  try {
    Object.defineProperty(sessions, PATCHED, { value: true, configurable: true })
  } catch {}

  return () => {
    // Restore only what is still ours so teardown order cannot clobber a
    // newer wrapper installed by a later apply (hot-reload re-apply).
    if (sessions.prompt === promptWrapper) sessions.prompt = originalPromptRef
    if (selectModelWrapper !== undefined && sessions.selectModel === selectModelWrapper) {
      sessions.selectModel = originalSelectModelRef
    }
    pickedBySession.clear()
    try {
      delete sessions[PATCHED]
    } catch {}
  }
}

function savePastedImage(part) {
  const mediaType = part?.mediaType
  if (typeof part?.data !== 'string' || part.data.length === 0) {
    return { ok: false, error: 'image part carries no data' }
  }
  if (!Object.prototype.hasOwnProperty.call(MEDIA_EXT, mediaType)) {
    return { ok: false, error: `unsupported pasted media type ${mediaType ?? '(none declared)'} (png/jpeg/webp/gif/bmp only)` }
  }
  const buffer = Buffer.from(part.data, 'base64')
  const saved = saveImage(buffer, mediaType)
  if (!saved) {
    return { ok: false, error: `could not store pasted image (${mediaType})` }
  }
  return { ok: true, ...saved }
}

function currentModelOf(agent, agentDefaultModel, picked) {
  if (picked !== undefined && picked.provider !== undefined && picked.model !== undefined) {
    return picked
  }
  const logged = agent?.session?.requestHeader?.()?.config
  if (logged !== undefined && logged.provider !== undefined && logged.model !== undefined) {
    return { provider: logged.provider, model: logged.model }
  }
  const options = agent?.options
  if (options !== undefined && options.provider !== undefined && options.model !== undefined) {
    return { provider: options.provider, model: options.model }
  }
  const selection = agentDefaultModel?.currentSelection?.()
  if (selection !== undefined && selection.provider !== undefined && selection.model !== undefined) {
    return { provider: selection.provider, model: selection.model }
  }
  return undefined
}
