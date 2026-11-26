import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEnvFile, serializeEnvFile } from '../src/lib/envFile.js';
import { accessScopeSchema } from '../src/lib/domain.schemas.js';

test('parse .env prend en charge commentaires, export, guillemets, valeurs vides et multilignes', () => {
  const parsed = parseEnvFile(
    [
      '# commentaire',
      'export TOKEN="abc=123#456"',
      "SINGLE='a=b#c'",
      'EMPTY=',
      'PLAIN=value # commentaire',
      'HASH=value#literal',
      'MULTI="ligne 1\nligne 2"',
      '',
    ].join('\n'),
  );
  assert.deepEqual(parsed, [
    { key: 'TOKEN', value: 'abc=123#456' },
    { key: 'SINGLE', value: 'a=b#c' },
    { key: 'EMPTY', value: '' },
    { key: 'PLAIN', value: 'value' },
    { key: 'HASH', value: 'value#literal' },
    { key: 'MULTI', value: 'ligne 1\nligne 2' },
  ]);
});

test('la sérialisation conserve toutes les valeurs au round-trip sans interpolation', () => {
  const entries = [
    { key: 'EMPTY', value: '' },
    { key: 'QUOTES', value: 'double " and simple \' and \\' },
    { key: 'MULTILINE', value: 'first\nsecond\r\nthird' },
    { key: 'UNICODE', value: 'clé 🔐 = # $HOME' },
    { key: 'NO_EXECUTION', value: '$(touch /tmp/never) `whoami` ${HOME}' },
  ];
  assert.deepEqual(parseEnvFile(serializeEnvFile(entries)), entries);
});

test('le dernier doublon gagne et les limites sont appliquées', () => {
  assert.deepEqual(parseEnvFile('A=1\nA=2\n'), [{ key: 'A', value: '2' }]);
  assert.throws(() => parseEnvFile('A=1\n'.repeat(501)), { code: 'ENV_FILE_TOO_MANY_ENTRIES' });
  assert.throws(() => parseEnvFile(`A="${'x'.repeat(100 * 1024)}"`), { code: 'ENV_FILE_TOO_LARGE' });
});

test('les périmètres d’accès sont explicites et EXPORT exige READ', () => {
  const secretId = '123e4567-e89b-42d3-a456-426614174000';
  assert.equal(
    accessScopeSchema.safeParse({
      scopeType: 'ENVIRONMENT',
      secretIds: [secretId],
      permissions: ['READ'],
    }).success,
    false,
  );
  assert.equal(
    accessScopeSchema.safeParse({ scopeType: 'SELECTED_SECRETS', secretIds: [], permissions: ['READ'] }).success,
    false,
  );
  assert.equal(
    accessScopeSchema.safeParse({ scopeType: 'ENVIRONMENT', secretIds: [], permissions: ['EXPORT'] }).success,
    false,
  );
  assert.equal(
    accessScopeSchema.safeParse({
      scopeType: 'SELECTED_SECRETS',
      secretIds: [secretId],
      permissions: ['READ', 'EXPORT'],
    }).success,
    true,
  );
});
