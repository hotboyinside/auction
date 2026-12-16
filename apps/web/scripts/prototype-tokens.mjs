import { cp, writeFile } from 'node:fs/promises'
import { compile } from 'sass'

const { css } = compile('src/styles/prototype.scss', { charset: false })

await cp('public/fonts', '../../docs/prototype/assets/fonts', {
  recursive: true,
})
await writeFile('../../docs/prototype/styles/tokens.css', css + '\n')
