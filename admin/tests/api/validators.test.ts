import { configFromServerSchema } from '../../src/api/validators';
import { configSchema } from '../../src/schemas/config';

const validConfig = (overrides: Record<string, unknown> = {}) => ({
  additionalFields: [],
  allowedLevels: 2,
  allowedContentTypes: [],
  restrictedContentTypes: [],
  availableAudience: [],
  contentTypes: [],
  contentTypesNameFields: {},
  contentTypesPopulate: {},
  gql: { navigationItemRelated: [] },
  pathDefaultFields: {},
  cascadeMenuAttached: true,
  preferCustomContentTypes: false,
  strictMode: false,
  ...overrides,
});

describe.each([
  ['configFromServerSchema', configFromServerSchema],
  ['configSchema', configSchema],
])('%s', (_, schema) => {
  it.each([true, false])('passes strictMode %s through', (strictMode) => {
    expect(schema.parse(validConfig({ strictMode })).strictMode).toBe(strictMode);
  });

  it('rejects a strictMode that is not a boolean', () => {
    expect(schema.safeParse(validConfig({ strictMode: 'yes' })).success).toBe(false);
  });
});

describe('configFromServerSchema', () => {
  it('rejects a config without strictMode', () => {
    const { strictMode: _omitted, ...withoutStrictMode } = validConfig();

    expect(configFromServerSchema.safeParse(withoutStrictMode).success).toBe(false);
  });
});

describe('configSchema', () => {
  it('defaults strictMode to false when omitted', () => {
    const { strictMode: _omitted, ...withoutStrictMode } = validConfig();

    expect(configSchema.parse(withoutStrictMode).strictMode).toBe(false);
  });
});
