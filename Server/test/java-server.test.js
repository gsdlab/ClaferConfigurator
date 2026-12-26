// Full server/browser smoke: actual Express routes, compiler, solver and Graphviz.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');

// The tools are released together, with the same version.
const { version } = require('../package.json');

const serverSource = path.resolve(__dirname, '..');
const output = path.join(serverSource, 'test-results', 'java-server');

async function executable(name) {
  for (const directory of (process.env.PATH || '').split(path.delimiter)) {
    if (!directory) continue;
    const file = path.join(directory, name);
    try {
      await fs.access(file, fs.constants.X_OK);
      if ((await fs.stat(file)).isFile()) return await fs.realpath(file);
    } catch {}
  }
  throw new Error(`Required executable is missing: ${name}`);
}

async function until(action, description, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await action();
    if (result) return result;
    await delay(150);
  }
  throw new Error(`Timed out: ${description}`);
}

async function unusedPort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function fixture() {
  assert.notEqual(process.platform, 'win32', 'This server smoke harness currently requires Linux or macOS');
  assert.ok(process.env.CLAFER_TOOLS, 'Set CLAFER_TOOLS to an installed Java Clafer tools directory');
  const bundle = path.resolve(process.env.CLAFER_TOOLS);
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'clafer-configurator Java '));
  const app = path.join(work, 'Server');
  const commands = path.join(work, 'runtime commands');
  const attempts = path.join(work, 'legacy-attempts');
  await fs.mkdir(output, { recursive: true });
  await fs.cp(serverSource, app, { recursive: true, filter: file => {
    const relative = path.relative(serverSource, file).split(path.sep);
    return !relative.some(part => ['node_modules', '.git', 'uploads', 'test', 'test-results'].includes(part));
  } });
  await fs.mkdir(path.join(app, 'uploads'));
  await fs.symlink(path.join(serverSource, 'node_modules'), path.join(app, 'node_modules'), 'dir');
  await fs.mkdir(commands);
  for (const file of ['claferc', 'claferc.jar', 'clafersg', 'clafersg.jar']) {
    await fs.copyFile(path.join(bundle, file), path.join(commands, file));
    if (!file.endsWith('.jar')) await fs.chmod(path.join(commands, file), 0o755);
  }
  for (const name of ['java', 'dot', 'dirname', 'readlink', 'uname']) {
    await fs.symlink(await executable(name), path.join(commands, name));
  }
  const trap = path.join(commands, 'clafer');
  for (const name of ['clafer', 'claferIG']) {
    await fs.writeFile(path.join(commands, name), '#!/bin/sh\nprintf attempted >> "$CLAFER_SMOKE_ATTEMPTS"\nexit 86\n', { mode: 0o755 });
  }
  const env = { ...process.env, PATH: commands, CLAFER_SMOKE_ATTEMPTS: attempts,
    JAVA_TOOL_OPTIONS: `-Dclafer.executable="${trap}"` };
  delete env.JDK_JAVA_OPTIONS;
  delete env._JAVA_OPTIONS;
  // Prove the tripwire works before trusting the absence of fallback attempts.
  for (const name of ['clafer', 'claferIG']) {
    const probe = spawnSync(path.join(commands, name), [], { env });
    assert.equal(probe.status, 86);
    assert.match(await fs.readFile(attempts, 'utf8'), /attempted/);
    await fs.unlink(attempts);
  }
  const configFile = path.join(app, 'config.json');
  const config = JSON.parse(await fs.readFile(configFile, 'utf8'));
  assert.equal(config.compiler, 'claferc', 'The app must retain its Java compiler default');
  config.port = await unusedPort();
  await fs.writeFile(configFile, JSON.stringify(config));
  await fs.writeFile(path.join(app, 'Examples', 'SmokeBase.cfr'), 'abstract Base\n  child ?\n');
  const child = spawn(process.execPath, ['ClaferConfigurator.js'], { cwd: app, env, detached: true,
    stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  let spawnError;
  child.on('error', error => { spawnError = error; });
  child.stdout.on('data', chunk => { log += chunk; });
  child.stderr.on('data', chunk => { log += chunk; });
  const base = `http://127.0.0.1:${config.port}`;
  const request = async (route, data) => {
    const response = await fetch(base + route, data === undefined
      ? { signal: AbortSignal.timeout(10000) }
      : { method: 'POST', body: data instanceof FormData ? data : new URLSearchParams(data),
          signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, `${route}: ${await response.clone().text()}`);
    return response;
  };
  const noFallback = async () => {
    await assert.rejects(fs.access(attempts), { code: 'ENOENT' }, 'A retired compiler or claferIG executable was invoked');
  };
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      await Promise.race([new Promise(resolve => child.once('close', resolve)), delay(2000)]);
      try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
    await fs.writeFile(path.join(output, 'server.log'), log);
    await fs.rm(work, { recursive: true, force: true });
  };
  try {
    await until(async () => {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) throw new Error(`Server exited before readiness:\n${log}`);
      try { return (await fetch(base + '/initdata', { signal: AbortSignal.timeout(1000) })).ok; }
      catch { return false; }
    }, 'server startup');
    return { app, base, request, noFallback, close };
  } catch (error) { await close(); throw error; }
}

async function compile(server, key, source, extra = {}) {
  const sent = await server.request('/upload', { windowKey: key, fileExt: '.cfr',
    exampleFlag: '2', claferText: source, ss: 'none', ...extra });
  assert.equal(await sent.text(), 'OK');
  return compiled(server, key);
}

async function compiled(server, key) {
  return until(async () => {
    const result = await (await server.request('/poll', { windowKey: key, command: 'ping' })).json();
    return result.compiled_formats ? result : null;
  }, 'compiler result');
}

function formats(result) {
  return Object.fromEntries(result.compiled_formats.map(format => [format.id, format]));
}

function successful(result) {
  assert.equal(result.message, 'Success', result.compiler_message);
  const data = formats(result);
  assert.deepEqual(Object.keys(data).sort(), ['alloy', 'clafer_source', 'graph',
    'html', 'json', 'rich_explicit_clafer']);
  for (const format of Object.values(data)) {
    assert.equal(format.message, 'OK', format.id);
    assert.ok(format.result.length, format.id);
  }
  assert.ok(JSON.parse(data.json.result).iModule);
  return data;
}

async function control(server, key, operation, extra = {}) {
  return (await server.request('/control', { windowKey: key, operation, backend: 'chocoIG',
    intHighScopeValue: '7', defaultScopeValue: '1', allScopesDelta: '1', operation_arg1: '0', ...extra })).text();
}

async function solverOutput(server, key, pattern) {
  let text = '';
  await until(async () => {
    const value = await (await server.request('/poll', { windowKey: key, command: 'ping' })).json();
    text += (value.message || '') + (value.data || '') + (value.error || '');
    return pattern.test(text);
  }, `solver output matching ${pattern}`);
  return text;
}

// a model with reals, which clafersg solves with Z3 for the Choco-based backend; Alloy cannot express it
// (3.5 with extra, 1/3 without, which has no finite decimal expansion)
const realModel = 'Product\n  cost -> real\n  extra ?\n  [ if some extra then cost * 2 = 7 else cost * 3 = 1 ]\n';

function compiledWithoutAlloy(result) {
  assert.equal(result.message, 'Success', result.compiler_message);
  for (const format of Object.values(formats(result)))
    assert.equal(format.message, format.id === 'alloy' ? 'compile_error' : 'OK', format.id);
}

test('Configurator compiles, enumerates, reloads and filters with Java tools', { timeout: 180000 }, async () => {
  const server = await fixture();
  let browser;
  let context;
  let page;
  try {
    const init = await (await server.request('/initdata')).json();
    assert.ok(init.versions.includes(`claferc v${version}.`), init.versions);
    assert.ok(init.versions.includes(`clafersg v${version}.`), init.versions);
    const first = successful(await compile(server, 'smoke-static', 'Feature\n  extra ?\n'));
    assert.match(first.alloy.result, /sig Feature/);
    assert.equal(await control(server, 'smoke-static', 'run'), 'started');
    const one = await solverOutput(server, 'smoke-static', /"elements":.*\}\r?\n/);
    assert.match(one, /Feature/);
    await control(server, 'smoke-static', 'getInstances', { operation_arg1: '1' });
    const two = await solverOutput(server, 'smoke-static', /"elements":.*\}\r?\n/);
    assert.notEqual(one.includes('extra'), two.includes('extra'), 'The variants must cover both optional-feature choices');
    await control(server, 'smoke-static', 'setDefaultScope', { operation_arg1: '2' });
    await solverOutput(server, 'smoke-static', /Model is ready after the scope change/);
    successful(await compile(server, 'smoke-static', 'Feature\n  extra ?\n[ some Feature.extra ]\n'));
    await control(server, 'smoke-static', 'chocoIG-reload');
    await solverOutput(server, 'smoke-static', /Reloaded/);
    await control(server, 'smoke-static', 'getInstances', { operation_arg1: '1' });
    assert.match(await solverOutput(server, 'smoke-static', /"elements":.*\}\r?\n/), /extra/);
    await control(server, 'smoke-static', 'chocoIG-quit');
    await until(async () => (await (await server.request('/poll', {windowKey: 'smoke-static', command: 'ping'})).json()).completed, 'solver shutdown');

    const failed = await compile(server, 'smoke-static', 'Feature : Missing\n');
    assert.match(failed.compiler_message, /Missing/);
    for (const format of Object.values(formats(failed)).filter(value => value.id !== 'html')) {
      assert.equal(format.message, 'compile_error', format.id);
      assert.equal(format.result, '', `Stale output: ${format.id}`);
    }
    assert.match(formats(failed).html.result, /class="error"/);
    successful(await compile(server, 'smoke-static', 'Recovered\n'));
    await control(server, 'smoke-static', 'run');
    assert.match(await solverOutput(server, 'smoke-static', /"elements":.*\}\r?\n/), /Recovered/);
    await control(server, 'smoke-static', 'chocoIG-quit');

    successful(await compile(server, 'smoke-alloy', 'abstract Base\n  extra ?\nFeature : Base\n', { ss: 'simple' }));
    assert.equal(await control(server, 'smoke-alloy', 'run', { backend: 'alloyIG' }), 'started');
    const alloyOne = await solverOutput(server, 'smoke-alloy', /"elements":.*\}\r?\n/);
    assert.match(alloyOne, /"uid":"Feature","declarationUid":"Feature","super":"Base"/);
    await control(server, 'smoke-alloy', 'getInstances', { backend: 'alloyIG', operation_arg1: '1' });
    const alloyTwo = await solverOutput(server, 'smoke-alloy', /"elements":.*\}\r?\n/);
    assert.notEqual(alloyOne.includes('extra'), alloyTwo.includes('extra'));
    await control(server, 'smoke-alloy', 'setDefaultScope', { backend: 'alloyIG', operation_arg1: '2' });
    await solverOutput(server, 'smoke-alloy', /Global scope set to 2/);
    successful(await compile(server, 'smoke-alloy', 'ReloadedFeature\n', { ss: 'simple' }));
    await control(server, 'smoke-alloy', 'alloyIG-reload', { backend: 'alloyIG' });
    await control(server, 'smoke-alloy', 'getInstances', { backend: 'alloyIG', operation_arg1: '1' });
    await solverOutput(server, 'smoke-alloy', /ReloadedFeature/);
    await control(server, 'smoke-alloy', 'alloyIG-quit', { backend: 'alloyIG' });

    const imported = successful(await compile(server, 'smoke-imports',
      '//# OPTIONS --import=Examples/SmokeBase.cfr\nItem : Base\n[ some Item.child ]\n'));
    assert.match(imported.rich_explicit_clafer.result, /child/);
    const multipart = new FormData();
    for (const [key, value] of Object.entries({ windowKey: 'smoke-upload', fileExt: '.cfr', exampleFlag: '0', ss: 'none' })) multipart.set(key, value);
    multipart.set('claferFile', new Blob(['Uploaded\n']), 'model with spaces.cfr');
    assert.equal(await (await server.request('/upload', multipart)).text(), 'OK');
    assert.match(successful(await compiled(server, 'smoke-upload')).alloy.result, /sig Uploaded/);

    successful(await compile(server, 'smoke-unsat', 'Impossible\n[ no Impossible ]\n'));
    await control(server, 'smoke-unsat', 'run');
    await solverOutput(server, 'smoke-unsat', /No more instances found/);
    await control(server, 'smoke-unsat', 'chocoIG-quit');
    // Z3's REPL, as clafersg runs it for reals: its scope commands, values and last message
    compiledWithoutAlloy(await compile(server, 'smoke-real', realModel));
    await control(server, 'smoke-real', 'run');
    assert.match(await solverOutput(server, 'smoke-real', /"elements":.*\}\r?\n/), /"exact":"(7\/2|1\/3)"/);
    await control(server, 'smoke-real', 'setDefaultScope', { operation_arg1: '2' });
    await solverOutput(server, 'smoke-real', /Global scope = 2/);
    await control(server, 'smoke-real', 'getInstances', { operation_arg1: '3' });
    await solverOutput(server, 'smoke-real', /No more instances found\. Try increasing the scopes/);
    await control(server, 'smoke-real', 'chocoIG-quit');
    // the explicit backends: Choco, and Z3 for the model with reals; a temporal model needs clafersg (Alloy)
    for (const [backend, model, last] of [['chocoOnly', 'Feature\n  extra ?\n', /Consider increasing scopes/],
                                          ['z3IG', realModel, /Try increasing the scopes/]]) {
      const key = 'smoke-' + backend.toLowerCase();
      const compiledModel = await compile(server, key, model);
      if (backend === 'z3IG') compiledWithoutAlloy(compiledModel); else successful(compiledModel);
      assert.equal(await control(server, key, 'run', { backend }), 'started');
      await solverOutput(server, key, /"elements":.*\}\r?\n/);
      await control(server, key, 'getInstances', { backend, operation_arg1: '3' });
      await solverOutput(server, key, last);
      await control(server, key, backend + '-quit', { backend });
    }
    const temporal = await compile(server, 'smoke-temporal', 'A ?\n[ X some A ]\n');
    successful(temporal);
    assert.equal(temporal.temporal, true);
    const unsupported = await fetch(server.base + '/control', { method: 'POST',
      body: new URLSearchParams({ windowKey: 'smoke-temporal', operation: 'run', backend: 'chocoIG' }) });
    assert.equal(unsupported.status, 400);
    assert.match(await unsupported.text(), /supports only static models/);
    for (const backend of ['chocoOnly', 'z3IG']) {
      const refused = await fetch(server.base + '/control', { method: 'POST',
        body: new URLSearchParams({ windowKey: 'smoke-temporal', operation: 'run', backend }) });
      assert.equal(refused.status, 400, backend);
    }
    await control(server, 'smoke-temporal', 'run', { backend: 'alloyIG' });
    const singleState = await solverOutput(server, 'smoke-temporal', /"states":.*"loop":\s*0\}/);
    const trace = JSON.parse(singleState.split(/\r?\n/).find(line => line.startsWith("{")));
    assert.equal(trace.states.length, 1);
    assert.equal(trace.loop, 0);
    await control(server, 'smoke-temporal', 'alloyIG-quit', { backend: 'alloyIG' });

    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, acceptDownloads: true });
    await context.tracing.start({ screenshots: true, snapshots: true });
    page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(server.base);
    await page.locator('#help .window-closeButton').click();
    async function edit(source) {
      await page.evaluate(source => { ace.edit('console_editor').setValue(''); ace.edit('clafer_editor').setValue(source, -1); }, source);
      const result = page.waitForResponse(async response => response.url().endsWith('/poll') && !!(await response.json()).compiled_formats);
      await page.locator('#submitText').click();
      return (await result).json();
    }
    successful(await edit('BrowserModel\n  extra ?\n'));
    await page.locator('#instancesToGet').fill('1');
    await page.locator('#RunStop').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '1');
    await page.locator('#getInstances').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '2');
    assert.match(await page.locator('#table').innerText(), /extra/);
    const feature = page.locator('#table tr').filter({ has: page.locator('.id', { hasText: /^extra$/ }) }).locator('.typelabel');
    await feature.click();
    await page.waitForFunction(() => document.querySelector('#instancematch').textContent === '1');
    assert.match(await page.locator('#constraintDisplay').innerText(), /extra/);
    await feature.click();
    await page.waitForFunction(() => document.querySelector('#instancematch').textContent === '1');
    assert.match(await page.locator('#constraintDisplay').innerText(), /no .*extra/);
    await feature.click();
    await page.waitForFunction(() => document.querySelector('#instancematch').textContent === '2');
    const downloadReady = page.waitForEvent('download');
    await page.locator('#saveAll').click();
    const download = await downloadReady;
    assert.match(await fs.readFile(await download.path(), 'utf8'), /BrowserModel/);
    await page.locator('#chocoIG-quit').click();
    await page.waitForFunction(() => document.querySelector('#RunStop').value === 'Run');
    const invalid = await edit('BrowserModel : Missing\n');
    assert.match(invalid.compiler_message, /Missing/);
    await page.waitForFunction(() => ace.edit('console_editor').getValue().includes('Missing'));
    assert.equal(await page.locator('#RunStop').isDisabled(), true);
    successful(await edit('BrowserRecovered\n'));
    await page.locator('#RunStop').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '1');
    assert.match(await page.locator('#table').innerText(), /BrowserRecovered/);
    assert.doesNotMatch(await page.locator('#table').innerText(), /BrowserModel/);
    await page.locator('#chocoIG-quit').click();
    await page.waitForFunction(() => document.querySelector('#RunStop').value === 'Run');
    successful(await edit('Impossible\n[ no Impossible ]\n'));
    await page.locator('#RunStop').click();
    await page.waitForFunction(() => ace.edit('console_editor').getValue().includes('Could not generate any instance'));
    assert.equal(await page.locator('#instancecount').innerText(), '0');
    await page.locator('#chocoIG-quit').click();
    await page.waitForFunction(() => document.querySelector('#RunStop').value === 'Run');
    // the Configurator reads Z3's values and its last message, which ends the generation
    compiledWithoutAlloy(await edit(realModel));
    // one instance at a time, as the number of instances to get stays disabled after a quit
    await page.locator('#RunStop').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '1');
    await page.locator('#getInstances').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '2');
    await page.evaluate(() => ace.edit('console_editor').setValue(''));
    await page.locator('#getInstances').click();
    await page.waitForFunction(() => ace.edit('console_editor').getValue().includes('Could not generate any instance'));
    assert.match(await page.evaluate(() => ace.edit('console_editor').getValue()), /No more instances found\. Try increasing the scopes/);
    assert.equal(await page.locator('#instancecount').innerText(), '2');
    const costs = await page.locator('#table tr').filter({ has: page.locator('.id', { hasText: /^cost$/ }) }).locator('td').allInnerTexts();
    assert.deepEqual(costs.map(text => text.trim()).filter(text => text !== '' && text !== 'cost').sort(), [String(1/3), '3.5'], costs.join('|'));
    await page.locator('#chocoIG-quit').click();
    await page.waitForFunction(() => document.querySelector('#RunStop').value === 'Run');
    successful(await edit('AlloyProduct\n  extra ?\n'));
    await page.locator('#backend').selectOption('alloyIG');
    await page.locator('#instancesToGet').fill('1');
    await page.locator('#RunStop').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '1');
    await page.locator('#getInstances').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '2');
    assert.match(await page.locator('#table').innerText(), /AlloyProduct/);
    const alloyFeature = page.locator('#table tr').filter({ has: page.locator('.id', { hasText: /^extra$/ }) }).locator('.typelabel');
    await alloyFeature.click();
    await page.waitForFunction(() => document.querySelector('#instancematch').textContent === '1');
    const alloyDownloadReady = page.waitForEvent('download');
    await page.locator('#saveAll').click();
    const alloyDownload = await alloyDownloadReady;
    assert.match(await fs.readFile(await alloyDownload.path(), 'utf8'), /AlloyProduct/);
    await page.locator('#alloyIG-quit').click();
    await page.waitForFunction(() => document.querySelector('#RunStop').value === 'Run');
    await page.locator('#backend').selectOption('chocoIG');
    successful(await edit('Active ?\n[ X some Active ]\n'));
    await page.waitForFunction(() => document.querySelector('#backend')?.value === 'alloyIG'
      && ['chocoIG', 'chocoOnly', 'z3IG'].every(id => document.querySelector(`#backend option[value="${id}"]`)?.disabled === true));
    await page.locator('#instancesToGet').fill('1');
    await page.locator('#RunStop').click();
    await page.waitForFunction(() => document.querySelector('#instancecount')?.textContent === '1');
    assert.match(await page.locator('#table').innerText(), /Active/);
    await page.locator('#alloyIG-quit').click();
    await page.waitForFunction(() => document.querySelector('#RunStop').value === 'Run');
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: path.join(output, 'browser.png'), fullPage: true });
  } catch (error) {
    if (page) await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally {
    try {
      if (context) await context.tracing.stop({ path: path.join(output, 'browser-trace.zip') });
    } finally {
      if (browser) await browser.close();
      await server.noFallback().finally(() => server.close());
    }
  }
});
