const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

async function withServer(run) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'daymark-'));
  const server = createServer({ dataFile: path.join(directory, 'tasks.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl, path.join(directory, 'tasks.json'));
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(directory, { recursive: true, force: true });
  }
}

async function jsonRequest(url, method = 'GET', body) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { response, data: await response.json() };
}

test('creates, reads, updates, and deletes tasks with persisted storage', async () => {
  await withServer(async (baseUrl, dataFile) => {
    const empty = await jsonRequest(`${baseUrl}/api/tasks`);
    assert.deepEqual(empty.data, []);

    const created = await jsonRequest(`${baseUrl}/api/tasks`, 'POST', { title: '  Write tests  ' });
    assert.equal(created.response.status, 201);
    assert.equal(created.data.title, 'Write tests');
    assert.equal(created.data.completed, false);
    assert.ok(created.data.id);

    const updated = await jsonRequest(`${baseUrl}/api/tasks/${created.data.id}`, 'PATCH', {
      title: 'Ship tests', completed: true,
    });
    assert.equal(updated.response.status, 200);
    assert.equal(updated.data.title, 'Ship tests');
    assert.equal(updated.data.completed, true);

    const stored = JSON.parse(await fs.readFile(dataFile, 'utf8'));
    assert.equal(stored[0].title, 'Ship tests');

    const deleted = await jsonRequest(`${baseUrl}/api/tasks/${created.data.id}`, 'DELETE');
    assert.equal(deleted.response.status, 200);
    assert.deepEqual((await jsonRequest(`${baseUrl}/api/tasks`)).data, []);
  });
});

test('rejects invalid titles and reports missing tasks', async () => {
  await withServer(async (baseUrl) => {
    const blank = await jsonRequest(`${baseUrl}/api/tasks`, 'POST', { title: '   ' });
    assert.equal(blank.response.status, 400);

    const tooLong = await jsonRequest(`${baseUrl}/api/tasks`, 'POST', { title: 'x'.repeat(141) });
    assert.equal(tooLong.response.status, 400);

    const missing = await jsonRequest(`${baseUrl}/api/tasks/not-a-task`, 'PATCH', { completed: true });
    assert.equal(missing.response.status, 404);
  });
});
