/**
 * A minimal JSON Schema subset plus the argument validator the tools use.
 *
 * The plugin deliberately avoids a runtime dependency on
 * `@deepseek-ai/dsh-tools`: a profile installation does not resolve that
 * package, so the schema handling that `defineTool` would provide is
 * implemented here instead.
 *
 * The supported subset mirrors what the harness accepts:
 * `type` / `properties` / `required` / `additionalProperties` / `items` /
 * `enum` plus the `description` and `title` annotations.
 */

/** The JSON value types the schema subset can express. */
export type JsonSchemaType =
  | 'object'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'array'
  | 'null'

/** One node of the supported JSON Schema subset. */
export interface JsonSchema {
  type?: JsonSchemaType
  description?: string
  title?: string
  properties?: Record<string, JsonSchema>
  required?: readonly string[]
  additionalProperties?: boolean
  items?: JsonSchema
  enum?: readonly unknown[]
}

function typeOf(value: unknown): JsonSchemaType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  const kind = typeof value
  if (kind === 'number') return 'number'
  if (kind === 'boolean') return 'boolean'
  if (kind === 'string') return 'string'
  return 'object'
}

function matchesType(value: unknown, type: JsonSchemaType): boolean {
  const actual = typeOf(value)
  if (type === 'number') return actual === 'number'
  if (type === 'integer') return actual === 'number' && Number.isInteger(value)
  return actual === type
}

/**
 * Validate a value against a schema node.
 *
 * @returns one human-readable violation per problem; empty means valid.
 */
export function validateAgainstSchema(
  schema: JsonSchema,
  value: unknown,
  path = 'value',
): string[] {
  const violations: string[] = []

  if (schema.type !== undefined && !matchesType(value, schema.type)) {
    violations.push(`"${path}" must be of type ${schema.type}`)
    return violations
  }

  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    violations.push(`"${path}" must be one of ${JSON.stringify(schema.enum)}`)
  }

  if (schema.type === 'object') {
    const record = (value ?? {}) as Record<string, unknown>
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(record, key)) {
        violations.push(`"${path}.${key}" is required`)
      }
    }
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (!Object.hasOwn(record, key)) continue
      violations.push(...validateAgainstSchema(child, record[key], `${path}.${key}`))
    }
    if (schema.additionalProperties === false) {
      const declared = Object.keys(schema.properties ?? {})
      for (const key of Object.keys(record)) {
        if (!declared.includes(key)) {
          violations.push(`"${path}.${key}" is not an accepted property`)
        }
      }
    }
  }

  if (schema.type === 'array' && schema.items !== undefined) {
    const list = value as unknown[]
    for (let index = 0; index < list.length; index += 1) {
      violations.push(...validateAgainstSchema(schema.items, list[index], `${path}[${index}]`))
    }
  }

  return violations
}
