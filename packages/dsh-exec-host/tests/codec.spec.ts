import { describe, expect, it } from 'vite-plus/test'
import { runInNewContext } from 'node:vm'
import { decodeValue, encodeValue } from '../src/codec.ts'

/** Encode and decode a value with the codec under test. */
function roundTrip<T>(value: T): T {
  return decodeValue(encodeValue(value)) as T
}

/** The message of the error a call throws. */
function thrownMessage(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('expected the call to throw')
}

describe('codec header', () => {
  it('starts with the DSHW magic and the format version byte', () => {
    const bytes = encodeValue({ a: 1 })
    expect([...bytes.subarray(0, 4)]).toEqual([0x44, 0x53, 0x48, 0x57])
    expect(bytes[4]).toBe(1)
    expect(bytes.toString('latin1', 0, 4)).toBe('DSHW')
  })

  it('keeps the worst-case truncated error frame within the 1024-byte frame limit', () => {
    // protocol.ts cuts each text to floor((maxFrameBytes - 128) / 4) = 224 UTF-16 code units.
    const text = 'あ'.repeat(224)
    expect(encodeValue({ type: 'error', id: 1, error: { name: text, message: text } }).length).toBeLessThanOrEqual(1024)
  })
})

describe('codec primitives', () => {
  it('round-trips undefined, null, booleans, numbers and bigints', () => {
    for (const value of [
      undefined,
      null,
      true,
      false,
      0,
      1,
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
    ]) {
      expect(roundTrip(value)).toBe(value)
    }
    expect(Object.is(roundTrip(-0), -0)).toBe(true)
    expect(Number.isNaN(roundTrip(Number.NaN))).toBe(true)
    expect(roundTrip(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY)
    expect(roundTrip(Number.NEGATIVE_INFINITY)).toBe(Number.NEGATIVE_INFINITY)
    expect(roundTrip(123456789012345678901234567890n)).toBe(123456789012345678901234567890n)
    expect(roundTrip(-5n)).toBe(-5n)
  })

  it('round-trips every UTF-16 code unit, including lone surrogates, in at most two bytes per unit', () => {
    for (const text of ['', 'hello', 'héllo', '😀 x', '\ud800', '\udfff', 'a\ud800b\udc00c']) {
      const out = roundTrip(text)
      expect(out).toBe(text)
      expect(out.length).toBe(text.length)
    }
    expect(encodeValue('a'.repeat(1000)).length).toBeLessThanOrEqual(1000 + 16)
    expect(encodeValue('😀'.repeat(500)).length).toBeLessThanOrEqual(1000 * 2 + 16)
  })

  it('round-trips boxed Number, String, Boolean and BigInt objects', () => {
    const number = roundTrip(new Number(3)) as { valueOf(): number }
    expect(typeof number).toBe('object')
    expect(number.valueOf()).toBe(3)
    expect((roundTrip(new String('ab')) as { valueOf(): string }).valueOf()).toBe('ab')
    expect((roundTrip(new Boolean(true)) as { valueOf(): boolean }).valueOf()).toBe(true)
    expect((roundTrip(Object(5n)) as { valueOf(): bigint }).valueOf()).toBe(5n)
  })
})

describe('codec objects and arrays', () => {
  it('round-trips nested plain objects, undefined properties, class instances and null-prototype objects', () => {
    class Point {
      x = 1
      label = 'p'
    }
    const source = {
      a: 1,
      missing: undefined,
      point: new Point(),
      nullProto: Object.assign(Object.create(null), { n: 1 }),
    }
    const out = roundTrip(source) as typeof source & { missing: undefined }
    expect(out).toEqual(source)
    expect(Object.hasOwn(out, 'missing')).toBe(true)
    expect(Object.getPrototypeOf(out.point)).toBe(Object.prototype)
    expect(Object.getPrototypeOf(out.nullProto)).toBe(Object.prototype)
  })

  it('ignores symbol keys and non-enumerable properties', () => {
    const source: Record<PropertyKey, unknown> = { a: 1 }
    source[Symbol('k')] = 2
    Object.defineProperty(source, 'hidden', { value: 3, enumerable: false })
    const out = roundTrip(source) as Record<string, unknown>
    expect(Object.keys(out)).toEqual(['a'])
    expect('hidden' in out).toBe(false)
  })

  it('invokes getters, propagates a getter error unchanged, and defines __proto__ as an own property', () => {
    let calls = 0
    const getter = Object.defineProperty({}, 'value', {
      enumerable: true,
      get: () => {
        calls++
        return 42
      },
    })
    expect((roundTrip(getter) as { value: number }).value).toBe(42)
    expect(calls).toBe(1)

    const failure = new Error('getter failed')
    const throwing = Object.defineProperty({}, 'boom', {
      enumerable: true,
      get: () => {
        throw failure
      },
    })
    let caught: unknown
    try {
      encodeValue(throwing)
    } catch (error) {
      caught = error
    }
    expect(caught).toBe(failure)

    const proto = JSON.parse('{"__proto__": {"polluted": true}, "a": 1}') as Record<string, unknown>
    const defined = roundTrip(proto) as Record<string, unknown>
    expect(Object.hasOwn(defined, '__proto__')).toBe(true)
    expect(Object.getPrototypeOf(defined)).toBe(Object.prototype)
    expect((defined.__proto__ as { polluted: boolean }).polluted).toBe(true)
  })

  it('round-trips array holes, extra properties and sparse arrays', () => {
    const dense = new Array<unknown>(3) as unknown[] & { extra?: unknown }
    dense[0] = 1
    dense[2] = 3
    dense.extra = 'e'
    const denseOut = roundTrip(dense) as typeof dense
    expect(denseOut.length).toBe(3)
    expect(Object.hasOwn(denseOut, 1)).toBe(false)
    expect(denseOut[0]).toBe(1)
    expect(denseOut[2]).toBe(3)
    expect(denseOut.extra).toBe('e')

    const sparse = [] as unknown[] & { extra?: unknown }
    sparse.length = 5000
    sparse[4000] = 'far'
    sparse.extra = 'x'
    const sparseOut = roundTrip(sparse) as typeof sparse
    expect(sparseOut.length).toBe(5000)
    expect(sparseOut[4000]).toBe('far')
    expect(Object.hasOwn(sparseOut, 12)).toBe(false)
    expect(sparseOut.extra).toBe('x')
  })
})

describe('codec built-ins', () => {
  it('round-trips valid and invalid Dates', () => {
    expect(roundTrip(new Date(0)).getTime()).toBe(0)
    expect(Number.isNaN(roundTrip(new Date(Number.NaN)).getTime())).toBe(true)
  })

  it('round-trips RegExp source and flags and resets lastIndex to zero', () => {
    const original = /ab+c/gi
    original.lastIndex = 5
    const out = roundTrip(original)
    expect(out.source).toBe('ab+c')
    expect(out.flags).toBe('gi')
    expect(out.lastIndex).toBe(0)
  })

  it('round-trips Maps and Sets, including object and cyclic entries', () => {
    const key = { k: 1 }
    const map = new Map<unknown, unknown>([
      [key, 'v'],
      ['self', null],
    ])
    map.set('self', map)
    const mapOut = roundTrip(map)
    expect(mapOut).toBeInstanceOf(Map)
    expect(mapOut.size).toBe(2)
    expect(mapOut.get('self')).toBe(mapOut)
    expect([...mapOut.keys()].includes(key)).toBe(false)
    expect(mapOut.get([...mapOut.keys()][0] as object)).toBe('v')

    const set = new Set<unknown>([1])
    set.add(set)
    const setOut = roundTrip(set)
    expect(setOut).toBeInstanceOf(Set)
    expect(setOut.has(setOut)).toBe(true)
    expect(setOut.has(1)).toBe(true)
  })

  it('round-trips ArrayBuffer, DataView and all typed arrays and preserves a shared buffer', () => {
    const buffer = new ArrayBuffer(16)
    new Uint8Array(buffer).set([1, 2, 3, 4])
    const u8 = new Uint8Array(buffer, 2, 4)
    const u16 = new Uint16Array(buffer)
    const view = new DataView(buffer, 4, 8)
    const out = roundTrip({ buffer, u8, u16, view })
    expect(out.u8.buffer).toBe(out.u16.buffer)
    expect(out.u8.buffer).toBe(out.buffer)
    expect(out.view.buffer).toBe(out.buffer)
    expect(out.u8.byteOffset).toBe(2)
    expect(out.view.byteOffset).toBe(4)
    expect([...out.u16]).toEqual([...u16])

    for (const Ctor of [
      Uint8Array,
      Uint8ClampedArray,
      Int8Array,
      Uint16Array,
      Int16Array,
      Uint32Array,
      Int32Array,
      Float32Array,
      Float64Array,
      BigInt64Array,
      BigUint64Array,
    ]) {
      const value = new Ctor(2)
      const decoded = roundTrip(value)
      expect(decoded).toBeInstanceOf(Ctor)
      expect((decoded as { length: number }).length).toBe(2)
    }
  })

  it('round-trips Float16Array when the runtime provides it', () => {
    type Float16View = ArrayBufferView & { readonly length: number; [index: number]: number }
    type Float16Constructor = new (values: number[]) => Float16View
    const Float16 = (globalThis as unknown as { Float16Array?: Float16Constructor }).Float16Array
    if (Float16 === undefined) return
    const original = new Float16([1.5, -2, 0.25])
    const out = roundTrip(original)
    expect(out.constructor).toBe(Float16)
    expect(Array.from({ length: original.length }, (_, index) => out[index])).toEqual([1.5, -2, 0.25])
  })

  it('recognizes built-ins created in another realm', () => {
    const date = runInNewContext('new Date(42)') as Date
    const regexp = runInNewContext('/realm/gi') as RegExp
    const map = runInNewContext('new Map([["k", 1]])') as Map<string, number>
    const set = runInNewContext('new Set([2])') as Set<number>
    const out = roundTrip({ date, regexp, map, set })
    expect(out.date).toBeInstanceOf(Date)
    expect(out.date.getTime()).toBe(42)
    expect(out.regexp).toBeInstanceOf(RegExp)
    expect(out.regexp.source).toBe('realm')
    expect(out.map).toBeInstanceOf(Map)
    expect(out.map.get('k')).toBe(1)
    expect(out.set).toBeInstanceOf(Set)
    expect(out.set.has(2)).toBe(true)
  })

  it('keeps Buffer a Buffer and Uint8Array a Uint8Array', () => {
    const buffer = roundTrip(Buffer.from([1, 2, 3]))
    expect(Buffer.isBuffer(buffer)).toBe(true)
    expect([...buffer]).toEqual([1, 2, 3])
    const bytes = roundTrip(new Uint8Array([1, 2, 3]))
    expect(Buffer.isBuffer(bytes)).toBe(false)
    expect(bytes).toBeInstanceOf(Uint8Array)

    const backing = new ArrayBuffer(16)
    const view = new Uint8Array(backing, 4, 4)
    const slice = Buffer.from(backing, 4, 4)
    const shared = roundTrip({ backing, view, slice })
    expect(shared.slice.buffer).toBe(shared.backing)
    expect(shared.view.buffer).toBe(shared.backing)
    expect(shared.slice.byteOffset).toBe(4)
  })
})

describe('codec errors', () => {
  it('round-trips the standard error family with message, stack and cause', () => {
    for (const Ctor of [Error, TypeError, RangeError, ReferenceError, SyntaxError, EvalError, URIError]) {
      const original = new Ctor('bad input')
      const out = roundTrip(original)
      expect(out).toBeInstanceOf(Ctor)
      expect(out.message).toBe('bad input')
      expect(out.name).toBe(Ctor.name)
      expect(out.stack).toBe(original.stack)
    }
    const original = new TypeError('outer')
    original.cause = new RangeError('inner')
    const out = roundTrip(original)
    expect(out.cause).toBeInstanceOf(RangeError)
    expect((out.cause as Error).message).toBe('inner')
  })

  it('turns a custom error name into Error and ignores custom enumerable properties', () => {
    const custom = Object.assign(new Error('x'), { name: 'MyError', code: 'E_X' })
    const out = roundTrip(custom)
    expect(out).toBeInstanceOf(Error)
    expect(out.name).toBe('Error')
    expect('code' in out).toBe(false)
  })

  it('round-trips an AggregateError errors list when present', () => {
    const out = roundTrip(new AggregateError([new TypeError('a'), new Error('b')], 'many'))
    expect(out).toBeInstanceOf(AggregateError)
    expect(out.message).toBe('many')
    expect(out.errors).toHaveLength(2)
    expect(out.errors[0]).toBeInstanceOf(TypeError)
  })
})

describe('codec references', () => {
  it('preserves shared references and cycles', () => {
    const shared = { id: 1 }
    const array = roundTrip([shared, shared])
    expect(array[0]).toBe(array[1])

    const cyclic: { self?: unknown; value: number } = { value: 1 }
    cyclic.self = cyclic
    const cyclicOut = roundTrip(cyclic)
    expect(cyclicOut.self).toBe(cyclicOut)

    const list: unknown[] = []
    list.push(list)
    const listOut = roundTrip(list)
    expect(listOut[0]).toBe(listOut)
  })
})

describe('codec unsupported values', () => {
  it('uses V8 DataCloneError wording for functions and symbols', () => {
    expect(thrownMessage(() => encodeValue(() => 1))).toBe('() => 1 could not be cloned.')
    expect(thrownMessage(() => encodeValue(Symbol('s')))).toBe('Symbol(s) could not be cloned.')
    expect(thrownMessage(() => encodeValue({ callback: () => 1 }))).toBe('() => 1 could not be cloned.')
  })

  it('names other uncloneable objects', () => {
    expect(thrownMessage(() => encodeValue(Promise.resolve()))).toContain('#<Promise> could not be cloned.')
    expect(thrownMessage(() => encodeValue(new WeakMap()))).toContain('#<WeakMap> could not be cloned.')
    expect(thrownMessage(() => encodeValue(new WeakSet()))).toContain('#<WeakSet> could not be cloned.')
    expect(thrownMessage(() => encodeValue(new SharedArrayBuffer(4)))).toContain(
      '#<SharedArrayBuffer> could not be cloned.',
    )
    expect(thrownMessage(() => encodeValue(new Proxy({}, {})))).toContain('#<Object> could not be cloned.')
    expect(thrownMessage(() => encodeValue([1].values()))).toContain('could not be cloned.')
    expect(thrownMessage(() => encodeValue(new WeakRef({})))).toBe('#<WeakRef> could not be cloned.')
    expect(thrownMessage(() => encodeValue(new FinalizationRegistry(() => {})))).toBe(
      '#<FinalizationRegistry> could not be cloned.',
    )
    expect(
      thrownMessage(() =>
        encodeValue(
          (function* () {
            yield 1
          })(),
        ),
      ),
    ).toContain('could not be cloned.')
  })
})

describe('codec corrupt data', () => {
  it('rejects a truncated encoding at every prefix', () => {
    const bytes = encodeValue({ a: 'text', list: [1, 2, 3] })
    for (let length = 0; length < bytes.length; length++) {
      expect(() => decodeValue(bytes.subarray(0, length))).toThrow()
    }
  })

  it('rejects unknown tags, trailing bytes and the V8 wire format', () => {
    expect(() => decodeValue(Buffer.from([0x44, 0x53, 0x48, 0x57, 1, 0xee]))).toThrow(/unknown tag/)
    expect(() => decodeValue(Buffer.concat([encodeValue(1), Buffer.from([0])]))).toThrow(/trailing bytes/)
    expect(() => decodeValue(Buffer.from([0xff, 0x10, 0x00, 0x00, 0x00]))).toThrow(/invalid header/)
    expect(() => decodeValue(Buffer.from([0xff, 0x0f, 0x00, 0x00, 0x00]))).toThrow(/invalid header/)
  })
})
