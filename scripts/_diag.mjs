import { readFile } from 'node:fs/promises'
import { findKeyWork } from './fix-keys.mjs'

const src = await readFile('client.js', 'utf8')
console.log(findKeyWork(src))
