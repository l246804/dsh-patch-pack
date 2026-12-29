import { describe, expect, it } from 'vite-plus/test'
import { newRequestId } from '../client/plugin-client.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('newRequestId', () => {
  it('uses crypto.randomUUID when available', () => {
    const stub = Object.assign({} as Crypto, { randomUUID: () => '11111111-2222-4333-8444-555555555555' })
    expect(newRequestId(stub)).toBe('11111111-2222-4333-8444-555555555555')
  })

  it('falls back to getRandomValues when randomUUID is absent (insecure HTTP context)', () => {
    let counter = 1
    const stub = {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) {
          arr[i] = counter % 256
          counter += 1
        }
        return arr
      },
    } as Pick<Crypto, 'getRandomValues'> as Crypto
    const first = newRequestId(stub)
    expect(UUID_RE.test(first)).toBe(true)
    expect(newRequestId(stub)).not.toBe(first)
  })

  it('falls back to Math.random when crypto is undefined', () => {
    const id = newRequestId(undefined)
    expect(UUID_RE.test(id)).toBe(true)
  })
})
