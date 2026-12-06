// The form an MCP server asks for: a flat JSON schema of primitive fields.

export interface Field {
  name: string
  title: string
  description?: string
  type: 'string' | 'number' | 'integer' | 'boolean'
  options?: string[]
  required: boolean
}

/** The form fields an MCP server asked for (a flat JSON schema of primitives). */
export function schemaFields(schema: unknown): Field[] {
  const s = schema as { properties?: Record<string, Record<string, unknown>>; required?: string[] } | null
  const required = new Set(Array.isArray(s?.required) ? s!.required : [])
  return Object.entries(s?.properties ?? {}).flatMap(([name, p]) => {
    const type = p.type === 'number' || p.type === 'integer' || p.type === 'boolean' ? p.type : 'string'
    const options = Array.isArray(p.enum) ? (p.enum as unknown[]).map(String) : undefined
    return [{
      name,
      title: typeof p.title === 'string' ? p.title : name,
      ...(typeof p.description === 'string' ? { description: p.description } : {}),
      type,
      ...(options ? { options } : {}),
      required: required.has(name),
    }]
  })
}

