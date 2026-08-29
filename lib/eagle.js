// Eagle library writer (Eagle 2.x on-disk format).
//
// One annotated result is stored as a new library entry:
//   <library>/images/<ID>.info/
//     <name>.png            <- the annotated image
//     metadata.json         <- Eagle item metadata (folders: [<folderId>])
//
// Eagle watches its library images directory, so a correctly-formed .info
// folder is indexed into the referenced folder automatically. The format was
// verified against the user's own library (素材.library).

import { mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomId } from './annotate.js'

export function resolveEagleConfig(config) {
  const library = String(config?.eagleLibrary || '').trim()
  const folderId = String(config?.eagleFolderId || '').trim()
  if (!library) throw new Error('未配置 Eagle 库路径（config.eagleLibrary）')
  if (!folderId) throw new Error('未配置 Eagle 目标文件夹 id（config.eagleFolderId）')
  if (!existsSync(library)) throw new Error(`Eagle 库路径不存在: ${library}`)
  const imagesDir = join(library, 'images')
  if (!existsSync(imagesDir)) throw new Error(`Eagle 库缺少 images 目录: ${imagesDir}`)
  return { library, folderId, imagesDir }
}

/** Sanitize a file base name for the library entry. */
export function sanitizeBaseName(name) {
  const cleaned = String(name || 'art-review')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return cleaned || 'art-review'
}

function uniqueInfoDir(imagesDir, base) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randomId(13)
    const dir = join(imagesDir, `${id}.info`)
    if (!existsSync(dir)) return { id, dir }
  }
  throw new Error('无法生成不冲突的 Eagle 图片 id')
}

/**
 * Write one annotated PNG into the Eagle library's target folder.
 * @param config resolved eagle config ({library, folderId, imagesDir})
 * @param entry { buffer: Buffer, baseName: string, width: number, height: number }
 * @returns { id, path, name, folderId }
 */
export function saveToEagle(config, entry) {
  const { folderId, imagesDir } = config
  const buffer = entry.buffer
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('空图片数据')
  const ext = String(entry.ext || 'png').toLowerCase().replace(/^\./, '')
  const base = sanitizeBaseName(entry.baseName).replace(/\.[^.]+$/, '')
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const name = `${base}-${stamp}`
  const { id, dir } = uniqueInfoDir(imagesDir, name)
  mkdirSync(dir, { recursive: true })

  const fileName = `${name}.${ext}`
  writeFileSync(join(dir, fileName), buffer)

  const metadata = {
    annotation: '',
    ext,
    folders: [folderId],
    height: Math.round(Number(entry.height) || 0),
    id,
    isDeleted: false,
    modificationTime: Date.now(),
    name,
    size: buffer.length,
    tags: ['art-review'],
    url: '',
    width: Math.round(Number(entry.width) || 0),
    lastModified: Date.now(),
  }
  writeFileSync(join(dir, 'metadata.json'), JSON.stringify(metadata), 'utf8')

  return { id, path: join(dir, fileName), name, folderId }
}

/** List existing .info ids (for collision checks in tests). */
export function listInfoIds(imagesDir) {
  try {
    return readdirSync(imagesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^[A-Z0-9]{13}\.info$/.test(d.name))
      .map((d) => d.name.slice(0, 13))
  } catch {
    return []
  }
}
