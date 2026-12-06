import { expect, test } from 'bun:test'
import { schemaFields } from './elicit-schema'

test('reads a flat schema into form fields', () => {
  expect(
    schemaFields({
      type: 'object',
      properties: { name: { type: 'string', title: 'Name' }, count: { type: 'integer' }, ok: { type: 'boolean' }, size: { type: 'string', enum: ['s', 'm'] } },
      required: ['name'],
    }),
  ).toEqual([
    { name: 'name', title: 'Name', type: 'string', required: true },
    { name: 'count', title: 'count', type: 'integer', required: false },
    { name: 'ok', title: 'ok', type: 'boolean', required: false },
    { name: 'size', title: 'size', type: 'string', options: ['s', 'm'], required: false },
  ])
  expect(schemaFields(null)).toEqual([])
})
