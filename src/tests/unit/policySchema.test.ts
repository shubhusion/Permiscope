import * as fs from 'fs';
import * as path from 'path';
import Ajv2020 from 'ajv/dist/2020';

const schemaPath = path.resolve(__dirname, '../../../docs/policy.schema.json');
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8')) as Record<string, any>;
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

function expectValid(document: unknown): void {
  const valid = validate(document);
  if (!valid) throw new Error(ajv.errorsText(validate.errors));
  expect(valid).toBe(true);
}

function expectInvalid(document: unknown): void {
  expect(validate(document)).toBe(false);
}

describe('shared policy JSON Schema', () => {
  test('accepts the shipped example', () => {
    const example = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../../examples/policy.json'), 'utf-8'),
    );
    expectValid(example);
  });

  test('accepts an explicit unrestricted-command opt-in', () => {
    expectValid({
      version: 1,
      scopes: [
        {
          id: 'run_command:default',
          mode: 'replace',
          decision: 'ALLOW',
          allowUnrestrictedCommands: true,
        },
      ],
    });
  });

  test('accepts an extend scope without repeating the decision', () => {
    expectValid({
      version: 1,
      scopes: [
        {
          id: 'run_command:default',
          mode: 'extend',
          allowedCommands: ['python --version'],
        },
      ],
    });
  });

  test('rejects a new scope without actionName and decision', () => {
    expectInvalid({ version: 1, scopes: [{ allowedCommands: ['echo ok'] }] });
  });

  test('rejects mode without an id', () => {
    expectInvalid({
      version: 1,
      scopes: [{ mode: 'extend', allowedCommands: ['echo ok'] }],
    });
  });

  test('requires a decision when an id defaults to replace mode', () => {
    expectInvalid({ version: 1, scopes: [{ id: 'run_command:default' }] });
  });

  test('scope properties match the loader declarative fields', () => {
    const properties = schema.properties.scopes.items.properties as Record<string, unknown>;
    expect(Object.keys(properties).sort()).toEqual(
      [
        'id',
        'mode',
        'actionName',
        'decision',
        'allowedPaths',
        'allowedCommands',
        'allowUnrestrictedCommands',
        'blockedCommandPatterns',
        'roles',
      ].sort(),
    );
  });
});
