// Generates Binder Gauntlet unit portraits with PixelLab (Pro Flash, 128x128).
// Usage: node gen.cjs [--only id,id] [--concurrency N] [--force]
// Reads prompts from units.json; anchors from anchors.json (tribe prefix -> source_image_id).
// Writes apps/web/public/art/units/<id>.png and records each job in jobs.json.
const fs = require('fs')
const os = require('os')
const path = require('path')

const ROOT = path.resolve(__dirname, '../..')
const OUT = path.join(ROOT, 'apps/web/public/art/units')
const UNITS = require('./units.json')
const ANCHORS_FILE = path.join(__dirname, 'anchors.json')
const JOBS_FILE = path.join(__dirname, 'jobs.json')

const cfg = require(path.join(os.homedir(), '.claude.json'))
const server = cfg.projects['C:/Users/franc/code/binder-gauntlet'].mcpServers.pixellab
const URL_ = server.url
const AUTH = server.headers.Authorization

const TRIBE_BG = {
  wk: 'forest green (#3f9b4b)',
  ic: 'steel blue (#5d7894)',
  rs: 'violet (#8a59c2)',
  em: 'fiery orange (#e0692a)',
  cs: 'sea teal (#2b8fb0)',
  ar: 'rose magenta (#c2477d)',
  nt: 'parchment khaki (#9a8a6a)',
}

const style = (bg) =>
  `128x128 pixel art portrait for a fantasy auto-battler card game. One subject, centered in the middle 80% of the frame, with a bold silhouette readable at thumbnail size. Clean pixel art, limited palette, single-color dark outline, soft rim light, rich saturated color. Simple atmospheric background washed in ${bg}, darker at the edges. No text, letters, numbers, card frame, border, UI or watermark. Subject: `

const args = process.argv.slice(2)
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined }
const only = argVal('--only')?.split(',')
const concurrency = Number(argVal('--concurrency') ?? 1)
const force = args.includes('--force')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return d } }

let session = null
let rpcId = 0
async function rpc(method, params, notify = false) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: AUTH,
  }
  if (session) headers['Mcp-Session-Id'] = session
  const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++rpcId, method, params }
  const res = await fetch(URL_, { method: 'POST', headers, body: JSON.stringify(body) })
  const sid = res.headers.get('mcp-session-id')
  if (sid) session = sid
  if (notify) return null
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`)
  let msg
  if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
    const datas = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim())
    msg = datas.map((d) => JSON.parse(d)).find((m) => m.id === body.id)
  } else msg = JSON.parse(text)
  if (msg.error) throw new Error(JSON.stringify(msg.error))
  return msg.result
}

async function callTool(name, args) {
  const r = await rpc('tools/call', { name, arguments: args })
  const txt = (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n')
  if (r.isError) throw new Error(txt)
  if (r.structuredContent && typeof r.structuredContent === 'object') return r.structuredContent
  try { return JSON.parse(txt) } catch {}
  const pick = (k) => txt.match(new RegExp(`"?${k}"?\\s*[:=]\\s*"?([0-9a-f]{8}-[0-9a-f-]{27})`))?.[1]
  return { raw: txt, job_id: pick('job_id') ?? pick('background_job_id'), source_image_id: pick('source_image_id') ?? pick('image_id') }
}

async function generate(unit, anchors, jobs) {
  const tribe = unit.id.slice(0, 2)
  const args = {
    description: style(TRIBE_BG[tribe]) + unit.prompt,
    width: 128, height: 128, no_background: false, seed: 1,
  }
  const anchor = anchors[tribe]
  if (anchor && anchor !== unit.sourceId) {
    args.style_image = {
      source_image_id: anchor,
      usage_description: 'Match this pixel-art style: outline, shading, level of detail, lighting and the tinted atmospheric background. Do not copy its subject.',
    }
  }
  let started
  for (;;) {
    try { started = await callTool('create_image_pro_flash', args); break }
    catch (e) {
      if (/concurrent/i.test(e.message)) { await sleep(5000); continue }
      throw e
    }
  }
  const jobId = started.job_id
  if (!jobId) throw new Error(`no job_id in create response: ${String(started.raw ?? JSON.stringify(started)).slice(0, 500)}`)
  jobs[unit.id] = { job_id: jobId, source_image_id: started.source_image_id, status: 'processing' }
  fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 1))
  const dl = `https://api.pixellab.ai/mcp/images/${jobId}/download`
  for (let t = 0; t < 120; t++) {
    await sleep(5000)
    const res = await fetch(dl)
    if (res.ok && (res.headers.get('content-type') || '').includes('image')) {
      fs.writeFileSync(path.join(OUT, unit.id + '.png'), Buffer.from(await res.arrayBuffer()))
      jobs[unit.id].status = 'done'
      fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 1))
      return started.source_image_id
    }
    if (res.status >= 400 && res.status < 500 && res.status !== 404 && res.status !== 423 && res.status !== 425) {
      const st = await callTool('get_image', { job_id: jobId }).catch((e) => ({ raw: e.message }))
      if (/fail|error/i.test(JSON.stringify(st))) throw new Error(`job ${jobId} failed: ${JSON.stringify(st).slice(0, 300)}`)
    }
  }
  throw new Error(`timeout on ${unit.id} (job ${jobId})`)
}

;(async () => {
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bg-art-gen', version: '1.0.0' } })
  await rpc('notifications/initialized', {}, true)
  const anchors = load(ANCHORS_FILE, {})
  const jobs = load(JOBS_FILE, {})
  fs.mkdirSync(OUT, { recursive: true })
  let queue = UNITS.filter((u) => (only ? only.includes(u.id) : true))
    .filter((u) => force || !fs.existsSync(path.join(OUT, u.id + '.png')))
  console.log(`${queue.length} to generate, concurrency ${concurrency}`)
  let done = 0, failed = []
  async function worker() {
    while (queue.length) {
      const u = queue.shift()
      try {
        const sid = await generate(u, anchors, jobs)
        done++
        console.log(`[${done}] ${u.id} ok (${sid})`)
      } catch (e) {
        failed.push(u.id)
        console.log(`FAIL ${u.id}: ${e.message.slice(0, 300)}`)
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  console.log(`done ${done}, failed ${failed.length}${failed.length ? ': ' + failed.join(',') : ''}`)
})().catch((e) => { console.error(e); process.exit(1) })
