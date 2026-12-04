/**
 * Plain Jest + ts-jest in a Node environment.
 * Only pure modules are unit tested (domain logic, try-on client, i18n tables, architecture rules),
 * so no React Native preset / native mocks are needed. The proxy has its own `node --test` suite.
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json', diagnostics: false }],
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
