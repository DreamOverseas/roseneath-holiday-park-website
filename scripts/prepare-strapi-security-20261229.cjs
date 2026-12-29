/* Run in an isolated copy of the Strapi manifests. Never installs or deploys. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

function patch(manifest) {
  assert.equal(manifest.dependencies?.['@strapi/strapi'], '5.63.0');
  assert.equal(manifest.dependencies['react-router-dom'], '6.30.6');
  const overrides = { ...manifest.overrides };
  const changes = [
    ['axios', undefined, '1.23.0'],
    ['dompurify', '3.4.17', '3.5.2'],
    ['es-toolkit', undefined, '1.54.0'],
    ['minimatch@^11', '11.0.9', '11.0.30'],
    ['semver@^7', undefined, '7.8.6'],
    ['ws@^8', undefined, '8.23.4'],
    ['zod@^4', '4.6.6', '4.6.7'],
    ['hono', undefined, '4.13.28'],
    ['cross-spawn', undefined, '7.1.2'],
    ['tar', undefined, '8.1.5'],
    ['domutils', undefined, '4.1.2'],
    ['css-what', undefined, '8.1.0'],
  ];
  for (const [name, previous, next] of changes) {
    if (overrides[name] !== next) assert.equal(overrides[name], previous, name);
    overrides[name] = next;
  }
  return { ...manifest, overrides };
}

if (require.main === module) {
  const source = path.resolve(process.argv[2]);
  const destination = path.resolve(process.argv[3]);
  const result = patch(JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')));
  const lock = fs.readFileSync(path.join(source, 'package-lock.json'));
  fs.mkdirSync(destination, { mode: 0o700 });
  fs.writeFileSync(path.join(destination, 'package.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  fs.writeFileSync(path.join(destination, 'package-lock.json'), lock, { flag: 'wx' });
}
module.exports = patch;
