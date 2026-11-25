// Tiny --flag value parser for the CLIs.

const argv = process.argv.slice(2)

export function argStr(name: string, fallback: string): string {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback
}

export function argNum(name: string, fallback: number): number {
  const v = Number(argStr(name, String(fallback)))
  return Number.isFinite(v) ? v : fallback
}

export function argFlag(name: string): boolean {
  return argv.includes(`--${name}`)
}
