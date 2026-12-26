import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { releaseEnvProblems } from './check-release-env.mjs';

const valid = {
  EAS_BUILD_PROFILE: 'production',
  EXPO_PUBLIC_TRYON_PROXY_URL: 'https://proxy.example.com',
  EXPO_PUBLIC_PRIVACY_POLICY_URL: 'https://example.com/privacy',
};

test('production 需要兩個網址都是 https', () => {
  assert.deepEqual(releaseEnvProblems(valid), []);
  for (const name of ['EXPO_PUBLIC_TRYON_PROXY_URL', 'EXPO_PUBLIC_PRIVACY_POLICY_URL']) {
    for (const bad of [undefined, '', '  ', 'http://proxy.example.com', 'proxy.example.com', 'https://', 'https://localhost', 'https://<worker>',
      // new URL() 會自動修正這些寫法，但 App（src/config/env.ts）會當成沒有設定。
      'https:/proxy.example.com', 'https:proxy.example.com', 'https://proxy.example.com/a b']) {
      const problems = releaseEnvProblems({ ...valid, [name]: bad });
      assert.equal(problems.length, 1, `${name}=${bad}`);
      assert.match(problems[0], new RegExp(name));
    }
  }
});

test('兩個都沒設定時一次列出來', () => {
  assert.equal(releaseEnvProblems({ EAS_BUILD_PROFILE: 'production' }).length, 2);
});

test('其他 profile 與本機安裝不檢查', () => {
  assert.deepEqual(releaseEnvProblems({ EAS_BUILD_PROFILE: 'preview' }), []);
  assert.deepEqual(releaseEnvProblems({}), []);
});

test('以指令執行時用結束代碼擋下建置，且不印出網址', () => {
  const script = fileURLToPath(new URL('./check-release-env.mjs', import.meta.url));
  const run = (env) => spawnSync(process.execPath, [script], { env, encoding: 'utf8' });

  assert.equal(run(valid).status, 0);
  const failed = run({ ...valid, EXPO_PUBLIC_TRYON_PROXY_URL: 'http://private-proxy.example.com' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /EXPO_PUBLIC_TRYON_PROXY_URL/);
  assert.doesNotMatch(failed.stderr, /private-proxy/);
});
