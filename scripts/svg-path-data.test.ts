// Every literal <path d="…"> in the app must start with a move command. Figma's export can leave a layer NAME
// in `d` ("Vector_2", "basil:notification-on-solid"); the browser drops that path and logs an error on every
// page that draws it. The v2 bell carried four of them, and it is on nearly every screen.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [],
  )
}

function badPaths(source: string): string[] {
  return [...source.matchAll(/<path\b[^>]*?\sd="([^"]*)"/g)].map((m) => m[1]).filter((d) => !/^\s*[Mm]/.test(d))
}

describe('svg path data', () => {
  it('catches a layer name left in d', () => {
    expect(badPaths('<path d="Vector_2" /><path fill="x" d="M1 1h2" />')).toEqual(['Vector_2'])
  })

  it('has no malformed literal path in features, components or pages', () => {
    const files = ['features', 'components', 'pages'].flatMap(tsxFiles)
    expect(files.length).toBeGreaterThan(100)
    const bad = files.flatMap((f) => badPaths(readFileSync(f, 'utf8')).map((d) => `${f}: ${d}`))
    expect(bad).toEqual([])
  })
})
