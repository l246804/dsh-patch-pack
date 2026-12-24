/**
 * Portable binary codec for the execution host wire protocol.
 *
 * V8's structured-clone wire format is versioned with the V8 build that writes it: a frame emitted by a newer V8
 * (for example Electron's) cannot be read by the older V8 of a remote daemon and vice versa. This codec keeps the
 * structured-clone value model but encodes it in one self-describing format read by every V8.
 *
 * Wire layout: the 4-byte magic `DSHW` (0x44 0x53 0x48 0x57), the format version byte 1, one encoded value.
 * Every integer is unsigned 32-bit big-endian and every float is IEEE 754 float64 big-endian. A tag byte starts each
 * value; a string carries a UTF-16 code-unit count and a mode byte (0 = Latin-1, one byte per code unit; 1 = UTF-16LE,
 * two bytes per code unit), so it never exceeds two bytes per UTF-16 code unit. Objects are numbered in the order they
 * are first written; a later occurrence is a `reference` tag with that number, which preserves shared references and
 * cycles.
 */

import { Buffer } from 'node:buffer'
import { types } from 'node:util'

/** The 4-byte file signature that distinguishes this encoding from the V8 wire format (whose first byte is 0xff). */
const MAGIC = Buffer.from([0x44, 0x53, 0x48, 0x57])
/** The wire format version written after the magic and required by the decoder. */
const FORMAT_VERSION = 1
const HEADER_BYTES = MAGIC.length + 1

const TAG_UNDEFINED = 0x00
const TAG_NULL = 0x01
const TAG_FALSE = 0x02
const TAG_TRUE = 0x03
const TAG_NUMBER = 0x04
const TAG_BIGINT = 0x05
const TAG_STRING = 0x06
const TAG_OBJECT = 0x07
const TAG_ARRAY = 0x08
const TAG_SPARSE_ARRAY = 0x09
const TAG_DATE = 0x0a
const TAG_REGEXP = 0x0b
const TAG_MAP = 0x0c
const TAG_SET = 0x0d
const TAG_ARRAY_BUFFER = 0x0e
const TAG_DATA_VIEW = 0x0f
const TAG_TYPED_ARRAY = 0x10
const TAG_BUFFER = 0x11
const TAG_ERROR = 0x12
const TAG_BOXED_NUMBER = 0x13
const TAG_BOXED_STRING = 0x14
const TAG_BOXED_BOOLEAN = 0x15
const TAG_BOXED_BIGINT = 0x16
const TAG_REFERENCE = 0x17
const TAG_HOLE = 0x18

const STRING_MODE_LATIN1 = 0
const STRING_MODE_UTF16LE = 1

/** Error constructor names the protocol preserves. Any other error name decodes as `Error`, like V8's serializer. */
const ERROR_NAMES = [
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'EvalError',
  'URIError',
  'AggregateError',
] as const

const ERROR_FLAG_STACK = 0x01
const ERROR_FLAG_CAUSE = 0x02
const ERROR_FLAG_ERRORS = 0x04

type TypedArrayConstructor = new (buffer: ArrayBuffer, byteOffset: number, length: number) => ArrayBufferView

/** Typed array names in the order of their wire kind numbers. */
const TYPED_ARRAY_NAMES = [
  'Uint8Array',
  'Uint8ClampedArray',
  'Int8Array',
  'Uint16Array',
  'Int16Array',
  'Uint32Array',
  'Int32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
  'Float16Array',
] as const

/** Typed array constructors matching {@link TYPED_ARRAY_NAMES}; `Float16Array` is absent on older runtimes. */
const TYPED_ARRAYS: readonly (TypedArrayConstructor | undefined)[] = [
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
  (globalThis as unknown as { Float16Array?: TypedArrayConstructor }).Float16Array,
]

/** The value could not be cloned, in V8's DataCloneError wording. */
function cloneError(message: string): Error {
  const error = new Error(message)
  error.name = 'DataCloneError'
  return error
}

/** `Object.prototype.toString`'s tag without brackets, for an unsupported-value message. */
function objectTag(value: object): string {
  try {
    return Object.prototype.toString.call(value).slice(8, -1)
  } catch {
    return 'Object'
  }
}

/**
 * Name an unsupported object the way V8 does: `#<Tag> could not be cloned.`
 * @returns the tag, or undefined when the object is one this codec encodes.
 */
function unsupportedTag(value: object): string | undefined {
  if (types.isProxy(value)) return objectTag(value)
  if (types.isPromise(value)) return 'Promise'
  if (types.isWeakMap(value)) return 'WeakMap'
  if (types.isWeakSet(value)) return 'WeakSet'
  if (types.isSharedArrayBuffer(value)) return 'SharedArrayBuffer'
  if (types.isGeneratorObject(value)) return 'Generator'
  if (types.isMapIterator(value)) return 'Map Iterator'
  if (types.isSetIterator(value)) return 'Set Iterator'
  if (types.isModuleNamespaceObject(value)) return 'Module'
  const tag = objectTag(value)
  if (
    tag === 'WeakRef' ||
    tag === 'FinalizationRegistry' ||
    tag === 'DisposableStack' ||
    tag === 'AsyncDisposableStack' ||
    tag === 'AsyncGenerator' ||
    tag.endsWith('Iterator')
  )
    return tag
  return undefined
}

class ByteWriter {
  private buffer: Buffer
  private offset = 0

  constructor(initial = 256) {
    this.buffer = Buffer.allocUnsafe(initial)
  }

  private grow(extra: number): void {
    if (this.offset + extra <= this.buffer.length) return
    let size = this.buffer.length * 2
    while (size < this.offset + extra) size *= 2
    const next = Buffer.allocUnsafe(size)
    this.buffer.copy(next, 0, 0, this.offset)
    this.buffer = next
  }

  byte(value: number): void {
    this.grow(1)
    this.buffer[this.offset++] = value
  }

  u32(value: number): void {
    this.grow(4)
    this.buffer.writeUInt32BE(value, this.offset)
    this.offset += 4
  }

  f64(value: number): void {
    this.grow(8)
    this.buffer.writeDoubleBE(value, this.offset)
    this.offset += 8
  }

  bytes(value: Uint8Array): void {
    this.grow(value.length)
    this.buffer.set(value, this.offset)
    this.offset += value.length
  }

  finish(): Buffer {
    return Buffer.from(this.buffer.subarray(0, this.offset))
  }
}

class ByteReader {
  private readonly input: Uint8Array
  private readonly view: DataView
  offset = 0

  constructor(input: Uint8Array) {
    this.input = input
    this.view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  }

  get remaining(): number {
    return this.input.length - this.offset
  }

  private require(count: number): number {
    if (count < 0 || count > this.remaining) {
      throw new Error(`Execution host wire value is truncated at byte ${this.offset}`)
    }
    const at = this.offset
    this.offset += count
    return at
  }

  byte(): number {
    return this.input[this.require(1)]!
  }

  u32(): number {
    return this.view.getUint32(this.require(4), false)
  }

  f64(): number {
    return this.view.getFloat64(this.require(8), false)
  }

  bytes(count: number): Uint8Array {
    return this.input.subarray(this.require(count), this.offset)
  }
}

class ValueWriter {
  private readonly out = new ByteWriter()
  private readonly seen = new Map<object, number>()
  private nextId = 1

  write(value: unknown): Buffer {
    this.out.bytes(MAGIC)
    this.out.byte(FORMAT_VERSION)
    this.writeValue(value)
    return this.out.finish()
  }

  private remember(value: object): void {
    this.seen.set(value, this.nextId++)
  }

  private writeStringBody(text: string): void {
    let latin1 = true
    for (let index = 0; index < text.length; index++) {
      if (text.charCodeAt(index) > 0xff) {
        latin1 = false
        break
      }
    }
    this.out.u32(text.length)
    this.out.byte(latin1 ? STRING_MODE_LATIN1 : STRING_MODE_UTF16LE)
    this.out.bytes(latin1 ? Buffer.from(text, 'latin1') : Buffer.from(text, 'utf16le'))
  }

  private writeString(text: string): void {
    this.out.byte(TAG_STRING)
    this.writeStringBody(text)
  }

  private writeValue(value: unknown): void {
    if (value === null) {
      this.out.byte(TAG_NULL)
      return
    }
    switch (typeof value) {
      case 'undefined':
        this.out.byte(TAG_UNDEFINED)
        return
      case 'boolean':
        this.out.byte(value ? TAG_TRUE : TAG_FALSE)
        return
      case 'number':
        this.out.byte(TAG_NUMBER)
        this.out.f64(value)
        return
      case 'bigint': {
        const text = value.toString()
        const bytes = Buffer.from(text, 'utf8')
        this.out.byte(TAG_BIGINT)
        this.out.u32(bytes.length)
        this.out.bytes(bytes)
        return
      }
      case 'string':
        this.writeString(value)
        return
      case 'symbol':
        throw cloneError(`${String(value)} could not be cloned.`)
      case 'function':
        throw cloneError(`${Function.prototype.toString.call(value)} could not be cloned.`)
      case 'object':
        this.writeObject(value)
        return
      default:
        throw cloneError(`#<${typeof value}> could not be cloned.`)
    }
  }

  private writeReference(value: object): boolean {
    const id = this.seen.get(value)
    if (id === undefined) return false
    this.out.byte(TAG_REFERENCE)
    this.out.u32(id)
    return true
  }

  private writeObject(value: object): void {
    if (this.writeReference(value)) return
    const tag = unsupportedTag(value)
    if (tag !== undefined) throw cloneError(`#<${tag}> could not be cloned.`)

    if (Buffer.isBuffer(value)) {
      this.remember(value)
      this.out.byte(TAG_BUFFER)
      this.out.u32(value.length)
      if (value.buffer instanceof ArrayBuffer && value.buffer.byteLength <= Math.max(4096, value.byteLength)) {
        // A Buffer over a small standalone ArrayBuffer keeps its shared backing store, as the typed array views do.
        this.out.u32(value.byteOffset)
        this.writeValue(value.buffer)
      } else {
        // A Buffer over Node's large pooled allocation is copied so the pool stays out of the message.
        const copy = new ArrayBuffer(value.length)
        new Uint8Array(copy).set(value)
        this.out.u32(0)
        this.writeValue(copy)
      }
      return
    }
    if (types.isDataView(value)) {
      this.remember(value)
      this.out.byte(TAG_DATA_VIEW)
      this.out.u32(value.byteOffset)
      this.out.u32(value.byteLength)
      this.writeValue(value.buffer)
      return
    }
    if (types.isTypedArray(value)) {
      const kind = TYPED_ARRAY_NAMES.indexOf(objectTag(value) as (typeof TYPED_ARRAY_NAMES)[number])
      if (kind === -1) throw cloneError(`#<${objectTag(value)}> could not be cloned.`)
      this.remember(value)
      this.out.byte(TAG_TYPED_ARRAY)
      this.out.byte(kind)
      this.out.u32(value.length)
      this.out.u32(value.byteOffset)
      this.writeValue(value.buffer)
      return
    }
    if (types.isArrayBuffer(value)) {
      const bytes = new Uint8Array(value)
      this.remember(value)
      this.out.byte(TAG_ARRAY_BUFFER)
      this.out.u32(bytes.length)
      this.out.bytes(bytes)
      return
    }
    if (Array.isArray(value)) {
      this.writeArray(value)
      return
    }
    if (types.isDate(value)) {
      this.remember(value)
      this.out.byte(TAG_DATE)
      this.out.f64(value.getTime())
      return
    }
    if (types.isRegExp(value)) {
      this.remember(value)
      this.out.byte(TAG_REGEXP)
      this.writeStringBody(value.source)
      this.writeStringBody(value.flags)
      return
    }
    if (types.isMap(value)) {
      this.remember(value)
      this.out.byte(TAG_MAP)
      this.out.u32(value.size)
      for (const [key, item] of value) {
        this.writeValue(key)
        this.writeValue(item)
      }
      return
    }
    if (types.isSet(value)) {
      this.remember(value)
      this.out.byte(TAG_SET)
      this.out.u32(value.size)
      for (const item of value) this.writeValue(item)
      return
    }
    if (types.isNativeError(value)) {
      this.writeError(value)
      return
    }
    if (types.isNumberObject(value)) {
      this.remember(value)
      this.out.byte(TAG_BOXED_NUMBER)
      this.out.f64(Number.prototype.valueOf.call(value))
      return
    }
    if (types.isStringObject(value)) {
      this.remember(value)
      this.out.byte(TAG_BOXED_STRING)
      this.writeStringBody(String.prototype.valueOf.call(value))
      return
    }
    if (types.isBooleanObject(value)) {
      this.remember(value)
      this.out.byte(TAG_BOXED_BOOLEAN)
      this.out.byte(Boolean.prototype.valueOf.call(value) ? 1 : 0)
      return
    }
    if (types.isBigIntObject(value)) {
      this.remember(value)
      const text = BigInt.prototype.valueOf.call(value).toString()
      const bytes = Buffer.from(text, 'utf8')
      this.out.byte(TAG_BOXED_BIGINT)
      this.out.u32(bytes.length)
      this.out.bytes(bytes)
      return
    }
    if (types.isBoxedPrimitive(value)) throw cloneError(`#<${objectTag(value)}> could not be cloned.`)
    this.writePlainObject(value)
  }

  private writeError(value: Error): void {
    this.remember(value)
    const name = typeof value.name === 'string' ? value.name : 'Error'
    const nameIndex = ERROR_NAMES.indexOf(name as (typeof ERROR_NAMES)[number])
    const fields = nameIndex === -1 ? 0 : nameIndex
    const hasStack = typeof value.stack === 'string'
    const hasCause = Object.hasOwn(value, 'cause')
    const errors = nameIndex === ERROR_NAMES.length - 1 ? (value as AggregateError).errors : undefined
    const hasErrors = Array.isArray(errors)
    const flags =
      (hasStack ? ERROR_FLAG_STACK : 0) | (hasCause ? ERROR_FLAG_CAUSE : 0) | (hasErrors ? ERROR_FLAG_ERRORS : 0)

    this.out.byte(TAG_ERROR)
    this.out.byte(fields)
    this.out.byte(flags)
    this.writeStringBody(typeof value.message === 'string' ? value.message : '')
    if (hasStack) this.writeStringBody(value.stack as string)
    if (hasCause) this.writeValue((value as { readonly cause?: unknown }).cause)
    if (hasErrors && errors !== undefined) {
      this.out.u32(errors.length)
      for (const error of errors) this.writeValue(error)
    }
  }

  private writePlainObject(value: object): void {
    const keys = Object.keys(value)
    this.remember(value)
    this.out.byte(TAG_OBJECT)
    this.out.u32(keys.length)
    for (const key of keys) {
      this.writeStringBody(key)
      this.writeValue((value as Record<string, unknown>)[key])
    }
  }

  /** Encode an array, with the dense tag unless its holes make that wasteful. */
  private writeArray(value: unknown[]): void {
    const length = value.length
    let present = 0
    for (let index = 0; index < length; index++) if (Object.hasOwn(value, index)) present++
    const sparse = length > 1024 && present * 2 < length
    this.remember(value)
    if (sparse) {
      this.out.byte(TAG_SPARSE_ARRAY)
      this.out.u32(length)
      this.out.u32(present)
      for (let index = 0; index < length; index++) {
        if (!Object.hasOwn(value, index)) continue
        this.out.u32(index)
        this.writeValue(value[index])
      }
    } else {
      this.out.byte(TAG_ARRAY)
      this.out.u32(length)
      for (let index = 0; index < length; index++) {
        if (Object.hasOwn(value, index)) this.writeValue(value[index])
        else this.out.byte(TAG_HOLE)
      }
    }
    const extras = Object.keys(value).filter((key) => !isArrayIndex(key, length))
    this.out.u32(extras.length)
    for (const key of extras) {
      this.writeStringBody(key)
      this.writeValue((value as unknown as Record<string, unknown>)[key])
    }
  }
}

/** Whether a property key names an array index below `length` (the elements the array encoding already wrote). */
function isArrayIndex(key: string, length: number): boolean {
  if (key === '') return false
  const index = Number(key)
  return Number.isInteger(index) && index >= 0 && index < length && String(index) === key
}

class ValueReader {
  private readonly reader: ByteReader
  private readonly refs: unknown[] = []

  constructor(bytes: Uint8Array) {
    this.reader = new ByteReader(bytes)
  }

  read(): unknown {
    if (bytesHeader(this.reader) === false) {
      throw new Error('Execution host wire value has an invalid header: expected DSHW magic')
    }
    const version = this.reader.byte()
    if (version !== FORMAT_VERSION) {
      throw new Error(`Execution host wire value has an unsupported format version ${version}`)
    }
    const value = this.readValue()
    if (this.reader.remaining !== 0) {
      throw new Error(`Execution host wire value has ${this.reader.remaining} trailing bytes`)
    }
    return value
  }

  private readStringBody(): string {
    const length = this.reader.u32()
    const mode = this.reader.byte()
    if (mode === STRING_MODE_LATIN1) return Buffer.from(this.reader.bytes(length)).toString('latin1')
    if (mode === STRING_MODE_UTF16LE) return Buffer.from(this.reader.bytes(length * 2)).toString('utf16le')
    throw new Error(`Execution host wire value has an unknown string mode ${mode}`)
  }

  private readValue(): unknown {
    const tag = this.reader.byte()
    switch (tag) {
      case TAG_UNDEFINED:
        return undefined
      case TAG_NULL:
        return null
      case TAG_FALSE:
        return false
      case TAG_TRUE:
        return true
      case TAG_NUMBER:
        return this.reader.f64()
      case TAG_BIGINT:
        return BigInt(Buffer.from(this.reader.bytes(this.reader.u32())).toString('utf8'))
      case TAG_STRING:
        return this.readStringBody()
      case TAG_OBJECT:
        return this.readPlainObject()
      case TAG_ARRAY:
        return this.readArray(false)
      case TAG_SPARSE_ARRAY:
        return this.readArray(true)
      case TAG_DATE: {
        const value = new Date(this.reader.f64())
        this.refs.push(value)
        return value
      }
      case TAG_REGEXP: {
        const source = this.readStringBody()
        const flags = this.readStringBody()
        const value = new RegExp(source, flags)
        value.lastIndex = 0
        this.refs.push(value)
        return value
      }
      case TAG_MAP:
        return this.readMap()
      case TAG_SET:
        return this.readSet()
      case TAG_ARRAY_BUFFER:
        return this.readArrayBuffer()
      case TAG_DATA_VIEW:
        return this.readDataView()
      case TAG_TYPED_ARRAY:
        return this.readTypedArray()
      case TAG_BUFFER:
        return this.readBuffer()
      case TAG_ERROR:
        return this.readError()
      case TAG_BOXED_NUMBER: {
        const value = Object(this.reader.f64())
        this.refs.push(value)
        return value
      }
      case TAG_BOXED_STRING: {
        const value = Object(this.readStringBody())
        this.refs.push(value)
        return value
      }
      case TAG_BOXED_BOOLEAN: {
        const value = Object(this.reader.byte() !== 0)
        this.refs.push(value)
        return value
      }
      case TAG_BOXED_BIGINT: {
        const value = Object(BigInt(Buffer.from(this.reader.bytes(this.reader.u32())).toString('utf8')))
        this.refs.push(value)
        return value
      }
      case TAG_REFERENCE: {
        const id = this.reader.u32()
        if (id < 1 || id > this.refs.length) throw new Error(`Execution host wire value has an unknown reference ${id}`)
        return this.refs[id - 1]
      }
      case TAG_HOLE:
        throw new Error('Execution host wire value has a hole outside an array')
      default:
        throw new Error(`Execution host wire value has an unknown tag 0x${tag.toString(16)}`)
    }
  }

  private readPlainObject(): Record<string, unknown> {
    const count = this.reader.u32()
    const value: Record<string, unknown> = {}
    this.refs.push(value)
    for (let index = 0; index < count; index++) {
      const key = this.readStringBody()
      Object.defineProperty(value, key, {
        value: this.readValue(),
        enumerable: true,
        writable: true,
        configurable: true,
      })
    }
    return value
  }

  private readArray(sparse: boolean): unknown[] {
    const length = this.reader.u32()
    if (!sparse && length > this.reader.remaining)
      throw new Error('Execution host wire value is truncated before its array data')
    const value = new Array<unknown>(length)
    this.refs.push(value)
    if (sparse) {
      const count = this.reader.u32()
      for (let index = 0; index < count; index++) {
        const at = this.reader.u32()
        if (at >= length)
          throw new Error(`Execution host wire value has an array index ${at} beyond its length ${length}`)
        value[at] = this.readValue()
      }
    } else {
      for (let index = 0; index < length; index++) {
        if (this.reader.byte() === TAG_HOLE) continue
        this.reader.offset -= 1
        value[index] = this.readValue()
      }
    }
    const extras = this.reader.u32()
    for (let index = 0; index < extras; index++) {
      const key = this.readStringBody()
      Object.defineProperty(value, key, {
        value: this.readValue(),
        enumerable: true,
        writable: true,
        configurable: true,
      })
    }
    return value
  }

  private readMap(): Map<unknown, unknown> {
    const count = this.reader.u32()
    const value = new Map<unknown, unknown>()
    this.refs.push(value)
    for (let index = 0; index < count; index++) {
      const key = this.readValue()
      value.set(key, this.readValue())
    }
    return value
  }

  private readSet(): Set<unknown> {
    const count = this.reader.u32()
    const value = new Set<unknown>()
    this.refs.push(value)
    for (let index = 0; index < count; index++) value.add(this.readValue())
    return value
  }

  private readArrayBuffer(): ArrayBuffer {
    const length = this.reader.u32()
    if (length > this.reader.remaining)
      throw new Error('Execution host wire value is truncated before its ArrayBuffer data')
    const value = new ArrayBuffer(length)
    new Uint8Array(value).set(this.reader.bytes(length))
    this.refs.push(value)
    return value
  }

  private readDataView(): DataView {
    const byteOffset = this.reader.u32()
    const byteLength = this.reader.u32()
    const slot = this.refs.length
    this.refs.push(undefined)
    const buffer = this.readValue()
    if (!(buffer instanceof ArrayBuffer))
      throw new Error('Execution host wire value has a DataView without an ArrayBuffer')
    const view = new DataView(buffer, byteOffset, byteLength)
    this.refs[slot] = view
    return view
  }

  private readTypedArray(): ArrayBufferView {
    const kind = this.reader.byte()
    const length = this.reader.u32()
    const byteOffset = this.reader.u32()
    const slot = this.refs.length
    this.refs.push(undefined)
    const buffer = this.readValue()
    if (!(buffer instanceof ArrayBuffer))
      throw new Error('Execution host wire value has a typed array without an ArrayBuffer')
    const ctor = TYPED_ARRAYS[kind]
    if (ctor === undefined) throw new Error(`Execution host wire value has an unknown typed array kind ${kind}`)
    const view = new ctor(buffer, byteOffset, length)
    this.refs[slot] = view
    return view
  }

  private readBuffer(): Buffer {
    const length = this.reader.u32()
    const byteOffset = this.reader.u32()
    const slot = this.refs.length
    this.refs.push(undefined)
    const buffer = this.readValue()
    if (!(buffer instanceof ArrayBuffer))
      throw new Error('Execution host wire value has a Buffer without an ArrayBuffer')
    const value = Buffer.from(buffer, byteOffset, length)
    this.refs[slot] = value
    return value
  }

  private readError(): Error {
    const nameIndex = this.reader.byte()
    const flags = this.reader.byte()
    const message = this.readStringBody()
    const name = ERROR_NAMES[nameIndex]
    if (name === undefined) throw new Error(`Execution host wire value has an unknown error name ${nameIndex}`)
    const value = name === 'AggregateError' ? new AggregateError([], message) : new Error(message)
    if (name === 'TypeError') Object.setPrototypeOf(value, TypeError.prototype)
    if (name === 'RangeError') Object.setPrototypeOf(value, RangeError.prototype)
    if (name === 'ReferenceError') Object.setPrototypeOf(value, ReferenceError.prototype)
    if (name === 'SyntaxError') Object.setPrototypeOf(value, SyntaxError.prototype)
    if (name === 'EvalError') Object.setPrototypeOf(value, EvalError.prototype)
    if (name === 'URIError') Object.setPrototypeOf(value, URIError.prototype)
    this.refs.push(value)
    if ((flags & ERROR_FLAG_STACK) !== 0) value.stack = this.readStringBody()
    if ((flags & ERROR_FLAG_CAUSE) !== 0) {
      Object.defineProperty(value, 'cause', {
        value: this.readValue(),
        enumerable: false,
        writable: true,
        configurable: true,
      })
    }
    if ((flags & ERROR_FLAG_ERRORS) !== 0) {
      const count = this.reader.u32()
      const errors: unknown[] = []
      for (let index = 0; index < count; index++) errors.push(this.readValue())
      Object.defineProperty(value, 'errors', { value: errors, enumerable: false, writable: true, configurable: true })
    }
    return value
  }
}

/** Read the 4-byte magic, leaving the reader after it; returns false when it is not `DSHW`. */
function bytesHeader(reader: ByteReader): boolean {
  if (reader.remaining < HEADER_BYTES) throw new Error('Execution host wire value is truncated before its header')
  const saved = reader.offset
  for (let index = 0; index < MAGIC.length; index++) {
    if (reader.byte() !== MAGIC[index]) {
      reader.offset = saved
      return false
    }
  }
  return true
}

/**
 * Encode one structured-clone value into the portable wire format.
 * @param value - the value; unsupported values throw with V8's DataCloneError wording.
 * @returns the encoded bytes, starting with the `DSHW` header.
 */
export function encodeValue(value: unknown): Buffer {
  return new ValueWriter().write(value)
}

/**
 * Decode one value encoded by {@link encodeValue}.
 * @param bytes - the encoded value.
 * @returns the value.
 * @throws an Error naming the truncation, unknown tag or invalid reference when `bytes` is not a valid encoding.
 */
export function decodeValue(bytes: Uint8Array): unknown {
  return new ValueReader(bytes).read()
}

export { encodeValue as encode, decodeValue as decode }
