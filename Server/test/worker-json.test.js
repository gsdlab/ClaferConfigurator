// REPL chunks may start inside a JSON value; only complete records may be parsed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

function fixture() {
  const window = new JSDOM('<input id="instanceGenerationState" value="running">', { runScripts: 'outside-only' }).window;
  for (const lib of ['jquery', 'd3']) window.eval(fs.readFileSync(require.resolve(lib), 'utf8'));
  const commons = path.join(__dirname, '../commons/Client');
  for (const file of ['init.js', 'model/instance_converter.js']) window.eval(fs.readFileSync(path.join(commons, file), 'utf8'));
  window.eval(fs.readFileSync(path.join(__dirname, '../Client/utils/worker.js'), 'utf8'));
  const worker = Object.create(window.Worker.prototype);
  worker.host = { print() {}, storage: { backend: { presentation_specifics: {
    prompt_title: ['Choco> ', 'Z3> '], no_more_instances: ['No more instances found. Consider increasing scopes.']
  } } } };
  worker.data = { loadFromDataSource(source) {
    worker.xml = source.instancesXML;
    this.instanceCount = (worker.xml.match(/<instance>/g) || []).length;
  } };
  worker.unparsedInstances = ''; worker.freshUnparsedInstances = ''; worker.requiredNumberOfInstances = 1;
  worker.onGenerationSuccess = () => { worker.complete = true; };
  worker.onGenerationError = message => { throw new Error(message); };
  return { worker, window };
}

test('JSON survives every chunk boundary, including prompt and exhaustion text in strings', () => {
  const value = 'Choco> No more instances found. Consider increasing scopes.';
  const json = JSON.stringify({ formatVersion: 2, elements: [{ ident: 'text', uid: 'text', declarationUid: 'text', value, elements: [] }] }) + '\n';
  for (let cut = 1; cut < json.length; cut++) {
    const { worker, window } = fixture();
    worker.processIGOutput({ ig_args: '', data: 'Choco> ' + json.slice(0, cut), error: '' });
    worker.processIGOutput({ ig_args: '', data: json.slice(cut), error: '' });
    assert.equal(worker.complete, true, `cut ${cut}`);
    const document = new window.DOMParser().parseFromString(worker.xml, 'text/xml');
    assert.equal(JSON.parse(document.querySelector('clafer[id="text"] value').getAttribute('v')), value);
    window.close();
  }
});

test('exhaustion messages are removed as lines without trimming partial JSON', () => {
  const { worker, window } = fixture();
  const message = 'No more instances found. Consider increasing scopes.';
  const result = worker.checkForCommonErrorsAndFilter('{"elements":[]}\n' + message + '\n');
  assert.equal(result.error, message + '\n');
  assert.equal(result.filteredInput, '{"elements":[]}\n\n');
  window.close();
});

test('prompt-prefixed exhaustion terminates generation', () => {
  const { worker, window } = fixture();
  const message = 'No more instances found. Consider increasing scopes.';
  const result = worker.checkForCommonErrorsAndFilter('\nChoco> ' + message + '\n');
  assert.equal(result.error, message + '\n');
  assert.equal(result.filteredInput, '\n\n');
  window.close();
});

test('split exhaustion is detected only after its complete line arrives', () => {
  const text = '\nChoco> No more instances found. Consider increasing scopes.\n';
  for (let cut = 1; cut < text.length - 1; cut++) {
    const { worker, window } = fixture();
    worker.requiredNumberOfInstances = 2;
    worker.onGenerationError = message => { worker.exhausted = message; };
    worker.processIGOutput({ ig_args: '', data: text.slice(0, cut), error: '' });
    assert.equal(worker.exhausted, undefined, `premature at ${cut}`);
    worker.processIGOutput({ ig_args: '', data: text.slice(cut), error: '' });
    assert.match(worker.exhausted, /No more instances found/);
    window.close();
  }
});

test('Alloy exhaustion allows the explanatory suffix after its configured prefix', () => {
  const { worker, window } = fixture();
  worker.host.storage.backend.presentation_specifics = { prompt_title: ['Alloy> '], no_more_instances: 'No more instances found.' };
  const result = worker.checkForCommonErrorsAndFilter("Alloy> No more instances found. Try increasing the scopes to get more instances (type 'h' for help).\n");
  assert.equal(result.error, 'No more instances found.\n');
  assert.equal(result.filteredInput, '\n');
  window.close();
});
