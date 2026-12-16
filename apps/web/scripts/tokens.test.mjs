import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { compile, compileString } from 'sass'

function convert(value) {
  return compileString(
    `@use 'functions' as *; .sample { width: to-rem(${value}); }`,
    { loadPaths: ['src/styles'] },
  ).css
}

test('to-rem preserves fractional sizes and converts at 16px per rem', () => {
  assert.match(convert('736px'), /width: 46rem;/)
  assert.match(convert('31.25px'), /width: 1\.953125rem;/)
})

test('to-rem rejects non-pixel values', () => {
  for (const value of ['16', '1rem', '100%', 'auto']) {
    assert.throws(() => convert(value), /expects a value in px/)
  }
})

test('the standalone prototype uses the current web tokens', async () => {
  const { css } = compile('src/styles/prototype.scss', { charset: false })
  const saved = await readFile('../../docs/prototype/styles/tokens.css', 'utf8')
  assert.equal(
    saved.replaceAll('\r\n', '\n'),
    css + '\n',
    'Run pnpm --filter @auction/web generate:tokens',
  )
})

test('the prototype ships the web fonts and their license', async () => {
  const files = await readdir('public/fonts')
  assert.ok(files.includes('OFL.txt'))
  assert.ok(files.some((file) => file.endsWith('.woff2')))
  assert.deepEqual(
    (await readdir('../../docs/prototype/assets/fonts')).sort(),
    files.sort(),
  )

  for (const file of files) {
    const source = await readFile('public/fonts/' + file)
    const copy = await readFile('../../docs/prototype/assets/fonts/' + file)
    assert.ok(source.equals(copy), 'Regenerate prototype font assets — ' + file)
  }
})
