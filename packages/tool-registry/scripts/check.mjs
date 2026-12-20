// Validates semantic rules of tools.json that JSON Schema can't express.
// Run: node packages/tool-registry/scripts/check.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const path = fileURLToPath(new URL('../tools.json', import.meta.url))
const reg = JSON.parse(readFileSync(path, 'utf8'))
const errors = []
const ids = new Set()
const cats = new Set(reg.categories.map((c) => c.id))
const types = new Set(Object.keys(reg.types))

for (const t of reg.tools) {
  if (ids.has(t.id)) errors.push(`${t.id}: duplicate id`)
  ids.add(t.id)
  if (!cats.has(t.category)) errors.push(`${t.id}: unknown category ${t.category}`)
  for (const a of t.accepts) if (!types.has(a)) errors.push(`${t.id}: unknown accepts type ${a}`)
  if (!types.has(t.produces)) errors.push(`${t.id}: unknown produces type ${t.produces}`)
  if (t.runtime !== 'client' && !t.queue) errors.push(`${t.id}: server/hybrid tool needs a queue`)
  if (t.runtime === 'client' && t.queue) errors.push(`${t.id}: client tool must not have a queue`)
  const props = t.options?.properties ?? {}
  for (const [k, v] of Object.entries(props)) {
    if (v['x-secret'] && 'default' in v) errors.push(`${t.id}.${k}: secret fields must not have defaults`)
  }
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(`tool registry OK: ${reg.tools.length} tools, ${cats.size} categories`)
