/**
 * 兩個獨立的專案：
 *   - unit：純模組（domain、services、proxy 合約、翻譯、架構規則），ts-jest + Node，啟動快。
 *   - ui：以 jest-expo 執行整個 App 的畫面測試（tests/ui/*.test.tsx）。
 * Proxy 自己的測試另外用 `node --test` 執行（見 package.json）。
 */
const { transform: expoTransform } = require('jest-expo/jest-preset');

/** server/ 是 ESM，而 Jest 以 CommonJS 執行；轉換後兩個專案都能直接跑正式的 proxy handler。 */
const serverTransform = { '\\.mjs$': expoTransform['\\.[jt]sx?$'] };
const roots = ['<rootDir>/src', '<rootDir>/tests'];

module.exports = {
  // 沒有快取時（例如 CI），第一個畫面測試要先轉換整個 React Native，遠超過預設的 5 秒。
  testTimeout: 60000,
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      roots,
      testMatch: ['**/*.test.ts'],
      transform: {
        ...serverTransform,
        '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json', diagnostics: false }],
      },
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    },
    {
      displayName: 'ui',
      preset: 'jest-expo',
      roots,
      testMatch: ['**/*.test.tsx'],
      transform: serverTransform,
    },
  ],
};
